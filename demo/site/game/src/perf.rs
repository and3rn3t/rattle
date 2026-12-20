//! Whether this device is too slow for the full effects. The rule looks at nothing but the
//! times between frames, so it can be tested without a browser.

use std::collections::VecDeque;

/// Between verdicts the grid is drawn at most this often: 30 times a second.
pub const IDLE_FRAME_MS: f64 = 1000.0 / 30.0;

/// The frames looked at: the last two seconds of them.
const WINDOW_MS: f64 = 2000.0;
/// A device is slow when its frames, over the window, average more than this. A browser that
/// draws 30 frames a second (a phone in Low Power Mode) is under it.
const SLOW_MS: f64 = 40.0;
/// A gap this long is a pause (a hidden tab, a locked phone), not a slow frame.
const PAUSE_MS: f64 = 500.0;

/// Watches the time between frames, and says once when the device counts as slow.
#[derive(Default)]
pub struct FrameWatch {
    frames: VecDeque<f64>,
    total: f64,
    said: bool,
}

impl FrameWatch {
    pub fn new() -> Self {
        Self::default()
    }

    /// Takes the time between two frames in a row. True once, when the device counts as slow.
    pub fn frame(&mut self, ms: f64) -> bool {
        if self.said {
            return false;
        }
        if !(0.0..=PAUSE_MS).contains(&ms) {
            self.frames.clear();
            self.total = 0.0;
            return false;
        }
        self.frames.push_back(ms);
        self.total += ms;
        while let Some(&oldest) = self.frames.front() {
            if self.total - oldest < WINDOW_MS {
                break;
            }
            self.frames.pop_front();
            self.total -= oldest;
        }
        self.said = self.total >= WINDOW_MS && self.total / self.frames.len() as f64 > SLOW_MS;
        self.said
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// How many of `n` frames of `ms` each were answered with "step down".
    fn feed(w: &mut FrameWatch, ms: f64, n: usize) -> usize {
        (0..n).filter(|_| w.frame(ms)).count()
    }

    #[test]
    fn two_seconds_of_slow_frames_step_down_once() {
        let mut w = FrameWatch::new();
        assert_eq!(feed(&mut w, 41.0, 200), 1);
    }

    #[test]
    fn less_than_two_seconds_is_too_soon() {
        let mut w = FrameWatch::new();
        assert_eq!(feed(&mut w, 41.0, 48), 0); // 1 968 ms
    }

    #[test]
    fn forty_ms_exactly_is_not_slow() {
        let mut w = FrameWatch::new();
        assert_eq!(feed(&mut w, 40.0, 500), 0);
    }

    #[test]
    fn sixty_and_thirty_frames_a_second_are_not_slow() {
        let mut w = FrameWatch::new();
        assert_eq!(feed(&mut w, 16.7, 600) + feed(&mut w, 33.4, 600), 0); // 30 a second is Low Power Mode
    }

    #[test]
    fn the_two_seconds_slide() {
        let mut w = FrameWatch::new();
        feed(&mut w, 16.7, 300);
        assert_eq!(feed(&mut w, 60.0, 60), 1);
    }

    #[test]
    fn a_long_gap_is_a_pause_not_a_slow_frame() {
        let mut w = FrameWatch::new();
        feed(&mut w, 39.0, 40);
        assert!(!w.frame(5000.0));
        assert_eq!(feed(&mut w, 16.7, 300), 0);
    }

    #[test]
    fn the_idle_grid_is_drawn_thirty_times_a_second() {
        assert!((IDLE_FRAME_MS - 33.333).abs() < 0.001);
    }
}
