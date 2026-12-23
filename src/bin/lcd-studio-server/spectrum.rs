//! Audio samples to the visualizer message (same fields as NowPlaying.WebSocket).

use serde_json::{Value, json};
use std::f32::consts::TAU;

pub const WINDOW: usize = 2048;
const BANDS: usize = 16;

/// In-place radix-2 FFT; the length must be a power of two.
fn fft(re: &mut [f32], im: &mut [f32]) {
    let n = re.len();
    let mut j = 0;
    for i in 1..n {
        let mut bit = n >> 1;
        while j & bit != 0 {
            j ^= bit;
            bit >>= 1;
        }
        j |= bit;
        if i < j {
            re.swap(i, j);
            im.swap(i, j);
        }
    }
    let mut len = 2;
    while len <= n {
        for start in (0..n).step_by(len) {
            for k in 0..len / 2 {
                let (sin, cos) = (-TAU * k as f32 / len as f32).sin_cos();
                let (a, b) = (start + k, start + k + len / 2);
                let (r, i) = (re[b] * cos - im[b] * sin, re[b] * sin + im[b] * cos);
                (re[b], im[b]) = (re[a] - r, im[a] - i);
                (re[a], im[a]) = (re[a] + r, im[a] + i);
            }
        }
        len *= 2;
    }
}

/// -60 dB..-6 dB to 0..100
fn percent(amplitude: f32) -> u32 {
    ((20.0 * amplitude.max(1e-6).log10() + 60.0) / 54.0 * 100.0).clamp(0.0, 100.0) as u32
}

pub fn analyse(samples: &[f32; WINDOW], rate: f32) -> Value {
    let mut re: Vec<f32> = samples.iter().enumerate().map(|(i, s)| s * (0.5 - 0.5 * (TAU * i as f32 / WINDOW as f32).cos())).collect();
    let mut im = vec![0.0; WINDOW];
    fft(&mut re, &mut im);
    // log-spaced bands, 40 Hz to 16 kHz
    let bin = |band: usize| (40.0 * 400f32.powf(band as f32 / BANDS as f32) * WINDOW as f32 / rate) as usize;
    let spectrum: Vec<u32> = (0..BANDS)
        .map(|b| {
            let lo = bin(b).max(1);
            let hi = bin(b + 1).max(lo + 1).min(WINDOW / 2);
            percent((lo.min(hi - 1)..hi).map(|i| re[i].hypot(im[i])).fold(0.0, f32::max) * 4.0 / WINDOW as f32)
        })
        .collect();
    let mean = |r: std::ops::Range<usize>| spectrum[r.clone()].iter().sum::<u32>() / r.len() as u32;
    let rms = (samples.iter().map(|s| s * s).sum::<f32>() / WINDOW as f32).sqrt();
    json!({ "type": "audioVisualizer", "volume": percent(rms), "bass": mean(0..5), "mid": mean(5..11), "treble": mean(11..16), "spectrum": spectrum })
}

#[test]
fn a_tone_lands_in_its_band_and_silence_is_zero() {
    let tone = |hz: f32| std::array::from_fn(|i| 0.5 * (TAU * hz * i as f32 / 48000.0).sin());
    let peak = |hz| {
        let v = analyse(&tone(hz), 48000.0);
        let s: Vec<u64> = v["spectrum"].as_array().unwrap().iter().map(|x| x.as_u64().unwrap()).collect();
        (0..BANDS).max_by_key(|&i| (s[i], std::cmp::Reverse(i))).unwrap()
    };
    assert_eq!(peak(1000.0), 8); // 16 * log400(1000 / 40) = 8.6
    assert_eq!(peak(8000.0), 14); // 16 * log400(8000 / 40) = 14.1
    let silent = analyse(&[0.0; WINDOW], 48000.0);
    assert_eq!((silent["volume"].as_u64(), silent["bass"].as_u64()), (Some(0), Some(0)));
}
