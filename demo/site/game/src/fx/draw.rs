//! Paints the particles that `sim.rs` works out, on the 2D canvas over the stage.

use web_sys::CanvasRenderingContext2d;

use super::sim::{Burst, Particle};

/// The palette's bright colours. A particle's `hue` picks one.
const COLOURS: [&str; 5] = ["#22d3ee", "#fb4d8a", "#4ade80", "#facc15", "#a855f7"];
/// Shards come off a crack, which is pink.
const PINK: &str = COLOURS[1];

/// Paints every particle. The canvas is already cleared, and is scaled so that one unit is
/// one CSS pixel. A particle fades as it gets old.
pub fn paint(ctx: &CanvasRenderingContext2d, particles: &[Particle]) {
    for p in particles {
        let age = (p.age_ms / p.life_ms).clamp(0.0, 1.0);
        let (x, y) = (f64::from(p.x), f64::from(p.y));
        // Each particle turns at its own speed, which its first sideways speed sets.
        let turn = f64::from(p.age_ms) / 1000.0 * (4.0 + f64::from(p.vx.abs() % 7.0));
        ctx.set_global_alpha(f64::from(1.0 - age * age));
        match p.kind {
            // A streak along the way the spark is going.
            Burst::Sparks => {
                ctx.set_stroke_style_str(COLOURS[usize::from(p.hue) % COLOURS.len()]);
                ctx.set_line_width(2.0);
                ctx.begin_path();
                ctx.move_to(x, y);
                ctx.line_to(x - f64::from(p.vx) * 0.035, y - f64::from(p.vy) * 0.035);
                ctx.stroke();
            }
            // A splinter of the claim's card.
            Burst::Shards => {
                ctx.set_fill_style_str(PINK);
                ctx.save();
                let _ = ctx.translate(x, y);
                let _ = ctx.rotate(turn);
                ctx.begin_path();
                ctx.move_to(-5.0, -3.0);
                ctx.line_to(6.0, 0.0);
                ctx.line_to(-3.0, 4.0);
                ctx.close_path();
                ctx.fill();
                ctx.restore();
            }
            // A slip of paper, tumbling: it is drawn narrower as it turns.
            Burst::Confetti => {
                ctx.set_fill_style_str(COLOURS[usize::from(p.hue) % COLOURS.len()]);
                ctx.save();
                let _ = ctx.translate(x, y);
                let _ = ctx.rotate(turn * 0.5);
                let tall = 12.0 * turn.cos().abs().max(0.2);
                ctx.fill_rect(-4.0, -tall / 2.0, 8.0, tall);
                ctx.restore();
            }
        }
    }
    ctx.set_global_alpha(1.0);
}
