//! The picture: a little octopus looks the changed files over, then the verdict is stamped.

pub const WIDTH: usize = 48;
pub const ROWS: usize = 9;
const HEIGHT: usize = ROWS * 2;
/// The entrance. After it, the next `LOOP` frames go round for as long as the card is up.
pub const FRAMES: i32 = 60;
pub const LOOP: i32 = 32;
const STAMPS: i32 = 40;

const CLEAR: u32 = 0x0100_0000;
const EDGE: u32 = 0x4a2150;
const BODY: u32 = 0xf2789f;
const SHADE: u32 = 0xc9527f;
const SHINE: u32 = 0xffc2d4;
const BLUSH: u32 = 0xff5c7a;
const INK: u32 = 0x24122b;
const WHITE: u32 = 0xfff8f0;
const PAPER: u32 = 0xe9e6dc;
const LINE: u32 = 0x9a96a6;
const GOLD: u32 = 0xf2c14e;
const GLASS: u32 = 0xaee3f5;
const SAND: u32 = 0x5b5670;

const HEAD: [&str; 11] = [
    ".....eeeeee.....",
    "...eebbbbbbee...",
    "..ebhhbbbbbbbe..",
    ".ebhhbbbbbbbbbe.",
    ".ebhbbbbbbbbbbe.",
    "ebbbbbbbbbbbbbbe",
    "ebbbbbbbbbbbbbbe",
    "ebbbbbbbbbbbbbbe",
    "ebbbbbbbbbbbbbbe",
    "ebccbbbbbbbbccbe",
    ".ebbbbbbbbbbbbe.",
];
/// Two shapes of its curling arms.
const ARMS: [[&str; 3]; 2] = [
    ["ebbebbe..ebbebbe", "ebe.ebe..ebe.ebe", "se...se..es...es"],
    [".ebbebbeebbebbe.", ".ebe.ebe.ebe.ebe", "..se..se.es..es."],
];
/// Left eye; the right one is the same.
const OPEN: [&str; 4] = [".kk.", "kwkk", "kkkk", ".kk."];
const SHUT: [&str; 4] = ["....", "....", "kkkk", "...."];
const HAPPY: [&str; 4] = ["....", ".kk.", "k..k", "...."];
const SAD: [&str; 4] = ["....", "....", "kkkk", ".kk."];

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Verdict {
    Pass,
    Fail,
    Unsure,
}

impl Verdict {
    pub fn name(self) -> &'static str {
        match self {
            Verdict::Pass => "pass",
            Verdict::Fail => "fail",
            Verdict::Unsure => "unsure",
        }
    }
    fn tint(self) -> u32 {
        match self {
            Verdict::Pass => 0x4cc27a,
            Verdict::Fail => 0xe0564f,
            Verdict::Unsure => 0xeca53a,
        }
    }
    fn mark(self) -> [&'static str; 7] {
        match self {
            Verdict::Pass => [".......", "......#", ".....##", "#...##.", "##.##..", ".###...", "..#...."],
            Verdict::Fail => ["##...##", "###.###", ".#####.", "..###..", ".#####.", "###.###", "##...##"],
            Verdict::Unsure => [".#####.", "##...##", "....##.", "...##..", "...##..", ".......", "...##.."],
        }
    }
}

struct Canvas([u32; WIDTH * HEIGHT]);

impl Canvas {
    fn rect(&mut self, x: i32, y: i32, w: i32, h: i32, color: u32) {
        for j in y.max(0)..(y + h).min(HEIGHT as i32) {
            for i in x.max(0)..(x + w).min(WIDTH as i32) {
                self.0[j as usize * WIDTH + i as usize] = color;
            }
        }
    }
    fn sprite(&mut self, x: i32, y: i32, rows: &[&str], mark: u32) {
        for (j, row) in rows.iter().enumerate() {
            for (i, c) in row.chars().enumerate() {
                let color = match c {
                    'e' => EDGE,
                    'b' => BODY,
                    's' => SHADE,
                    'h' => SHINE,
                    'c' => BLUSH,
                    'k' => INK,
                    'w' => WHITE,
                    '#' => mark,
                    _ => continue,
                };
                self.rect(x + i as i32, y + j as i32, 1, 1, color);
            }
        }
    }
}

/// 0 before `from`, 1 after `to`, and smooth between.
fn ease(t: i32, from: i32, to: i32) -> f32 {
    let u = ((t - from) as f32 / (to - from) as f32).clamp(0.0, 1.0);
    u * u * (3.0 - 2.0 * u)
}

pub fn pixels(t: i32, verdict: Verdict, files: usize) -> [u32; WIDTH * HEIGHT] {
    let mut c = Canvas([CLEAR; WIDTH * HEIGHT]);
    let sheets = files.clamp(1, 3) as i32;
    let is_stamped = t >= STAMPS;
    let after = t - STAMPS - 3;
    let is_done = after >= 0;
    let idle = (t >= FRAMES).then(|| (t - FRAMES) % LOOP);
    // The glass travels over the files on the end of an outstretched arm.
    let reach = ease(t, 10, 15) - ease(t, STAMPS - 9, STAMPS - 4);
    let glass = 19 + (ease(t, 15, STAMPS - 10) * ((sheets - 1) * 7) as f32).round() as i32;

    for i in 0..sheets {
        let x = 19 + i * 7;
        let is_read = t >= 15 && glass >= x;
        c.rect(x, 7, 6, 10, EDGE);
        c.rect(x + 1, 8, 4, 9, if is_stamped { verdict.tint() } else { PAPER });
        c.rect(x + 4, 7, 2, 2, CLEAR);
        for line in 0..3 {
            let color = if is_stamped { WHITE } else if is_read { BODY } else { LINE };
            c.rect(x + 2, 10 + line * 2, 2, 1, color);
        }
    }

    // It pops up from under the floor, a little too far, and settles.
    let rise = ((1.0 - ease(t, 0, 7)) * 16.0 - (ease(t, 5, 8) - ease(t, 8, 12)) * 2.0).round() as i32;
    let hop = if verdict == Verdict::Pass && is_done && after < 14 {
        ((after as f32 / 7.0 * std::f32::consts::PI).sin().abs() * 3.0).round() as i32
    } else {
        0
    };
    let shake = if verdict == Verdict::Fail && is_done && after < 10 { 1 - 2 * (after % 2) } else { 0 };
    let is_sad = verdict == Verdict::Fail && is_done;
    let bob = i32::from(!is_sad && idle.is_some_and(|p| p >= LOOP / 2));
    let (x, y) = (1 + shake, 3 + rise - hop + i32::from(is_sad) + bob);
    c.sprite(x, y, &HEAD, 0);
    // Sad arms barely stir.
    let arms = match idle {
        Some(p) => (p / if is_sad { 16 } else { 8 } % 2) as usize,
        None if t == FRAMES - 1 || is_sad => 0,
        None => (t / 4 % 2) as usize,
    };
    c.sprite(x, y + 11, &ARMS[arms], 0);

    let eye = if verdict == Verdict::Pass && is_done {
        HAPPY
    } else if is_sad {
        SAD
    } else if t % 27 == 24 || idle.is_some_and(|p| (20..23).contains(&p)) {
        SHUT
    } else {
        OPEN
    };
    // Its eyes follow the glass, and stay on the stamp afterwards.
    let look = i32::from(t >= 12);
    c.sprite(x + 2 + look, y + 5, &eye, 0);
    // Puzzled, one eye sits higher than the other.
    c.sprite(x + 10 + look, y + 5 - i32::from(verdict == Verdict::Unsure && is_done), &eye, 0);
    match (verdict, is_done) {
        (Verdict::Pass, true) => {
            c.rect(x + 7, y + 9, 2, 1, INK);
            c.rect(x + 6, y + 8, 1, 1, INK);
            c.rect(x + 9, y + 8, 1, 1, INK);
        }
        (Verdict::Fail, true) => {
            c.rect(x + 7, y + 8, 2, 1, INK);
            c.rect(x + 6, y + 9, 1, 1, INK);
            c.rect(x + 9, y + 9, 1, 1, INK);
        }
        _ => c.rect(x + 7, y + 9, 2, 1, INK),
    }
    // A tear rolls down.
    if let Some(p) = idle.filter(|_| is_sad) {
        c.rect(x + 3, y + 9 + p / 8, 1, 2, GLASS);
    }

    if reach > 0.0 {
        let gx = x + 15 + ((glass - x - 15) as f32 * reach).round() as i32;
        c.rect(x + 15, 13, gx - x - 15, 2, BODY);
        c.rect(x + 15, 15, gx - x - 15, 1, SHADE);
        c.rect(gx + 1, 8, 4, 1, GOLD);
        c.rect(gx, 9, 1, 4, GOLD);
        c.rect(gx + 5, 9, 1, 4, GOLD);
        c.rect(gx + 1, 13, 4, 1, GOLD);
        c.rect(gx + 1, 9, 4, 4, GLASS);
        c.rect(gx + 2, 9, 1, 2, WHITE);
        c.rect(gx + 1, 14, 2, 1, GOLD);
    }

    c.rect(0, 17, WIDTH as i32, 1, SAND);

    // Bubbles drift up while it works.
    if t < FRAMES - 1 {
        for (from, bx) in [(4, 2), (18, 15), (30, 1)] {
            let age = t - from;
            if (0..14).contains(&age) {
                c.rect(bx + (age / 3) % 2, 12 - age, 1, 1, GLASS);
            }
        }
    }

    // The stamp comes down hard and throws dust.
    if t >= STAMPS - 4 {
        let float = i32::from(verdict == Verdict::Unsure && idle.is_some_and(|p| p % 16 >= 8));
        let top = (-9.0 + ease(t, STAMPS - 4, STAMPS) * 13.0).round() as i32 - float;
        c.sprite(40, top, &verdict.mark(), if is_stamped { verdict.tint() } else { LINE });
        let u = t - STAMPS;
        if (0..6).contains(&u) {
            c.rect(39 - u, 16 - u / 2, 1, 1, LINE);
            c.rect(47, 14 - u, 1, 1, LINE);
        }
    }
    if verdict == Verdict::Pass && is_done && t < FRAMES - 1 {
        for (i, (sx, sy)) in [(17, 3), (30, 2), (38, 13), (24, 4)].into_iter().enumerate() {
            if (after + i as i32 * 2) % 6 < 3 {
                c.rect(sx - 1, sy, 3, 1, GOLD);
                c.rect(sx, sy - 1, 1, 3, GOLD);
                c.rect(sx, sy, 1, 1, WHITE);
            }
        }
    }
    if let Some(p) = idle {
        if p < 24 {
            c.rect(1 + (p / 6) % 2, 12 - p / 2, 1, 1, GLASS);
        }
        if verdict == Verdict::Pass && p % 16 < 6 {
            let (sx, sy) = if p < 16 { (17, 3) } else { (38, 13) };
            c.rect(sx - 1, sy, 3, 1, GOLD);
            c.rect(sx, sy - 1, 1, 3, GOLD);
        }
    }
    c.0
}

fn base64(bytes: &[u8]) -> String {
    const SET: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let n = chunk.iter().enumerate().fold(0u32, |n, (i, &b)| n | u32::from(b) << (16 - 8 * i));
        for i in 0..4 {
            out.push(if i <= chunk.len() { SET[(n >> (18 - 6 * i) & 63) as usize] as char } else { '=' });
        }
    }
    out
}

/// The pixels as a Raster takes them: a half block to a cell, two pixels high.
pub fn cells(px: &[u32]) -> String {
    let mut bytes = Vec::with_capacity(WIDTH * ROWS * 12);
    for row in 0..ROWS {
        for x in 0..WIDTH {
            let (top, low) = (px[row * 2 * WIDTH + x], px[(row * 2 + 1) * WIDTH + x]);
            let cell = match (top, low) {
                (CLEAR, CLEAR) => [0x20, CLEAR, CLEAR],
                (CLEAR, low) => [0x2584, low, CLEAR],
                (top, low) => [0x2580, top, low],
            };
            cell.iter().for_each(|w| bytes.extend_from_slice(&w.to_le_bytes()));
        }
    }
    base64(&bytes)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn encodes_base64() {
        assert_eq!([base64(b"a"), base64(b"ab"), base64(b"abc")], ["YQ==", "YWI=", "YWJj"]);
    }

    #[test]
    fn every_frame_draws_and_each_verdict_ends_differently() {
        let all = [Verdict::Pass, Verdict::Fail, Verdict::Unsure];
        for v in all {
            for t in 0..FRAMES + LOOP {
                assert_eq!(cells(&pixels(t, v, 3)).len(), WIDTH * ROWS * 16);
            }
        }
        let ends: std::collections::HashSet<String> = all.iter().map(|&v| cells(&pixels(FRAMES - 1, v, 2))).collect();
        assert_eq!(ends.len(), 3);
    }

    #[test]
    fn it_keeps_moving_after_the_entrance() {
        for v in [Verdict::Pass, Verdict::Fail, Verdict::Unsure] {
            let shapes: std::collections::HashSet<String> = (FRAMES..FRAMES + LOOP).map(|t| cells(&pixels(t, v, 2))).collect();
            assert!(shapes.len() > 3, "{}", v.name());
        }
    }

    #[test]
    fn sprites_are_square_cut() {
        assert!(HEAD.iter().chain(ARMS.iter().flatten()).all(|row| row.len() == 16));
    }
}
