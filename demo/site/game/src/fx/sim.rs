//! The particles' physics: where each spark, shard and piece of confetti is, and when it is
//! gone. No page code: `draw.rs` paints what this works out.

/// A kind of burst.
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Burst {
    /// Off the stamp when a verdict lands.
    Sparks,
    /// From the crack in a claim that AnTT refused.
    Shards,
    /// On the end screen, for the top rank or a new best score.
    Confetti,
}

impl Burst {
    /// How many particles a burst has. A device that has stepped down gets half.
    pub fn count(self, stepped: bool) -> usize {
        let full = match self {
            Burst::Sparks => 24,
            Burst::Shards => 14,
            Burst::Confetti => 120,
        };
        if stepped { full / 2 } else { full }
    }

    /// The longest a particle of this burst lives.
    pub fn life_ms(self) -> f64 {
        match self {
            Burst::Sparks => 500.0,
            Burst::Shards | Burst::Confetti => 1200.0,
        }
    }

    /// The pull downwards, in pixels per second per second.
    fn gravity(self) -> f32 {
        match self {
            Burst::Sparks => 500.0,
            Burst::Shards => 1100.0,
            Burst::Confetti => 650.0,
        }
    }
}

/// One particle. Positions are in CSS pixels from the stage's top left corner; speeds are in
/// pixels per second.
#[derive(Clone, Copy)]
pub struct Particle {
    pub x: f32,
    pub y: f32,
    pub vx: f32,
    pub vy: f32,
    pub age_ms: f32,
    pub life_ms: f32,
    /// Which of the palette's colours it has.
    pub hue: u8,
    pub kind: Burst,
}

/// No more particles than this are alive at once.
pub const MAX_LIVE: usize = 300;

/// The simulation. Its random numbers come from its seed, so a burst can be repeated.
pub struct Sim {
    live: Vec<Particle>,
    rng: u32,
}

impl Sim {
    pub fn new(seed: u32) -> Self {
        Sim { live: Vec::new(), rng: seed.max(1) }
    }

    /// A number from 0 up to 1 (xorshift).
    fn random(&mut self) -> f32 {
        self.rng ^= self.rng << 13;
        self.rng ^= self.rng >> 17;
        self.rng ^= self.rng << 5;
        (self.rng >> 8) as f32 / (1u32 << 24) as f32
    }

    /// Starts a burst at a point.
    pub fn burst(&mut self, kind: Burst, x: f32, y: f32, stepped: bool) {
        let room = MAX_LIVE.saturating_sub(self.live.len());
        for _ in 0..kind.count(stepped).min(room) {
            let (a, b, c) = (self.random(), self.random(), self.random());
            let (vx, vy) = match kind {
                // Outwards in every direction.
                Burst::Sparks => {
                    let (angle, speed) = (a * std::f32::consts::TAU, 120.0 + b * 300.0);
                    (angle.cos() * speed, angle.sin() * speed - 60.0)
                }
                // A little sideways, then down.
                Burst::Shards => ((a - 0.5) * 260.0, -40.0 - b * 140.0),
                // Up and out, like a fountain.
                Burst::Confetti => ((a - 0.5) * 620.0, -220.0 - b * 420.0),
            };
            let life_ms = kind.life_ms() as f32 * (0.6 + 0.4 * c);
            let hue = (self.random() * 5.0) as u8;
            self.live.push(Particle { x, y, vx, vy, age_ms: 0.0, life_ms, hue, kind });
        }
    }

    /// Moves every particle on by `dt_ms`, and drops the ones whose time is up.
    pub fn step(&mut self, dt_ms: f32) {
        let dt = dt_ms / 1000.0;
        for p in &mut self.live {
            p.vy += p.kind.gravity() * dt;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.age_ms += dt_ms;
        }
        self.live.retain(|p| p.age_ms < p.life_ms);
    }

    pub fn live(&self) -> &[Particle] {
        &self.live
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bursts_have_their_counts_and_half_when_stepped() {
        use Burst::*;
        assert_eq!([Sparks, Shards, Confetti].map(|b| b.count(false)), [24, 14, 120]);
        assert_eq!([Sparks, Shards, Confetti].map(|b| b.count(true)), [12, 7, 60]);
    }

    #[test]
    fn particles_fall_and_die() {
        let mut s = Sim::new(7);
        s.burst(Burst::Shards, 100.0, 50.0, false);
        assert_eq!(s.live().len(), 14);
        let before: f32 = s.live().iter().map(|p| p.vy).sum();
        s.step(100.0);
        assert!(s.live().iter().map(|p| p.vy).sum::<f32>() > before, "gravity pulls down");
        for _ in 0..13 {
            s.step(100.0);
        }
        assert!(s.live().is_empty(), "all gone after 1 200 ms");
    }

    #[test]
    fn sparks_are_gone_in_half_a_second() {
        let mut s = Sim::new(7);
        s.burst(Burst::Sparks, 0.0, 0.0, false);
        for _ in 0..6 {
            s.step(100.0);
        }
        assert!(s.live().is_empty());
    }

    #[test]
    fn there_are_never_more_than_the_cap() {
        let mut s = Sim::new(7);
        for _ in 0..10 {
            s.burst(Burst::Confetti, 0.0, 0.0, false);
        }
        assert!(s.live().len() <= MAX_LIVE);
    }

    #[test]
    fn the_same_seed_gives_the_same_burst() {
        let (mut a, mut b) = (Sim::new(3), Sim::new(3));
        a.burst(Burst::Sparks, 1.0, 2.0, false);
        b.burst(Burst::Sparks, 1.0, 2.0, false);
        assert!(a.live().iter().zip(b.live()).all(|(p, q)| p.vx == q.vx && p.vy == q.vy));
    }
}
