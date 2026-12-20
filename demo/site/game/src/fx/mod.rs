//! The effects layer: a neon grid behind the stage's content and particles over it.
//!
//! Two canvases are added to the stage. `grid.rs` draws the grid on the first with a shader;
//! `sim.rs` works out the particles and `draw.rs` paints them on the second. This file is the
//! frame loop, and the rules for when it runs:
//!
//! - Nothing is drawn while the page is hidden or the stage is out of view.
//! - Between verdicts the grid is drawn at most 30 times a second. While a pulse or a
//!   particle is alive, every frame is drawn.
//! - A device whose frames are slow (`perf::FrameWatch`) steps down once: the grid stands
//!   still between verdicts, and bursts have half their particles.
//! - A visitor who asks for reduced motion gets the grid drawn once, and nothing else.
//! - Without WebGL 2, or when the browser takes the graphics context away, the stage keeps
//!   its still background. Particles need only a 2D canvas, and carry on.
//! - The canvases are as large as the stage, and a tall stage's are less sharp
//!   (`perf::canvas_scale`), so that the work of a drawing has a limit.
//!
//! The layer is decoration: nothing in the game waits for it, and it takes no clicks.

pub mod draw;
pub mod grid;
pub mod sim;

use std::cell::RefCell;
use std::rc::Rc;

use wasm_bindgen::prelude::*;
use web_sys::{CanvasRenderingContext2d, Element, HtmlCanvasElement, HtmlElement, IntersectionObserver, IntersectionObserverEntry, MediaQueryList, ResizeObserver};

use crate::perf::{FrameWatch, IDLE_FRAME_MS, canvas_scale};
use crate::story::Tone;
use grid::Grid;
use sim::{Burst, Sim};

/// How long the grid's pulse lasts.
const PULSE_MS: f64 = 500.0;
/// How far the floor slides towards the player, in squares per second.
const DRIFT: f64 = 0.3;
/// The pulse's colours: the palette's green and pink.
const GREEN: [f32; 3] = [0.290, 0.871, 0.502];
const PINK: [f32; 3] = [0.984, 0.302, 0.541];
/// How often the readout's numbers change.
const READOUT_MS: f64 = 500.0;

thread_local! {
    /// The page's one effects layer, once it has started.
    static LAYER: RefCell<Option<Fx>> = const { RefCell::new(None) };
}

/// Runs `with` on the page's effects layer, if it has started.
pub fn with(with: impl FnOnce(&Fx)) {
    let layer = LAYER.with(|layer| layer.borrow().clone());
    if let Some(fx) = layer {
        with(&fx);
    }
}

/// A handle on the effects layer.
#[derive(Clone)]
pub struct Fx {
    layer: Rc<Layer>,
}

struct Layer {
    stage: HtmlElement,
    behind: HtmlCanvasElement,
    over: HtmlCanvasElement,
    /// The 2D canvas's pen, where the browser gives one.
    pen: Option<CanvasRenderingContext2d>,
    readout: HtmlElement,
    media: Option<MediaQueryList>,
    /// The shader, while the browser lets it run.
    grid: RefCell<Option<Grid>>,
    now: RefCell<Now>,
    /// The function the browser calls for each frame.
    tick: RefCell<Option<Closure<dyn FnMut(f64)>>>,
}

/// What changes from frame to frame.
struct Now {
    sim: Sim,
    watch: FrameWatch,
    /// When the last frame was, while frames follow each other.
    last: Option<f64>,
    /// When the grid was last drawn.
    grid_at: f64,
    /// The pulse's colour and when it began.
    pulse: Option<([f32; 3], f64)>,
    /// The grid has to be drawn again whatever the time: its canvas changed, or a pulse ended.
    stale: bool,
    /// There is paint on the canvas over the stage.
    painted: bool,
    stepped: bool,
    reduced: bool,
    in_view: bool,
    running: bool,
    bursts: u32,
    readout: bool,
    frames: u32,
    counted_from: f64,
    /// The stage's size in CSS pixels, and the canvases' dots per CSS pixel.
    width: f64,
    height: f64,
    scale: f64,
}

impl Fx {
    /// Adds the canvases to the stage and starts the loop.
    pub fn start(stage: &HtmlElement) -> Fx {
        let page = stage.owner_document().expect("the stage is in a page");
        let canvas = |class: &str| -> HtmlCanvasElement {
            let canvas = page.create_element("canvas").expect("a canvas").unchecked_into::<HtmlCanvasElement>();
            canvas.set_class_name(class);
            let _ = canvas.set_attribute("aria-hidden", "true");
            canvas
        };
        let (behind, over) = (canvas("fx-grid"), canvas("fx-over"));
        let readout = page.create_element("p").expect("a paragraph").unchecked_into::<HtmlElement>();
        readout.set_id("fx-readout");
        let _ = readout.set_attribute("aria-hidden", "true");
        readout.set_hidden(true);
        let _ = stage.prepend_with_node_1(&behind);
        let _ = stage.append_with_node_2(&over, &readout);

        let pen = over.get_context("2d").ok().flatten().and_then(|pen| pen.dyn_into().ok());
        let grid = Grid::new(&behind);
        let media = window().match_media("(prefers-reduced-motion: reduce)").ok().flatten();
        let reduced = media.as_ref().is_some_and(MediaQueryList::matches);
        let now = Now {
            sim: Sim::new(js_sys::Date::now() as u32),
            watch: FrameWatch::new(),
            last: None,
            grid_at: 0.0,
            pulse: None,
            stale: true,
            painted: false,
            stepped: false,
            reduced,
            in_view: true,
            running: false,
            bursts: 0,
            readout: false,
            frames: 0,
            counted_from: 0.0,
            width: 0.0,
            height: 0.0,
            scale: 1.0,
        };
        let layer = Rc::new(Layer {
            stage: stage.clone(),
            behind,
            over,
            pen,
            readout,
            media,
            grid: RefCell::new(grid),
            now: RefCell::new(now),
            tick: RefCell::new(None),
        });
        layer.say("data-grid", if layer.grid.borrow().is_some() { "shader" } else { "still" });
        layer.say("data-bursts", "0");
        layer.say_motion();
        layer.listen();
        layer.fit();
        layer.wake();
        let fx = Fx { layer };
        LAYER.with(|layer| *layer.borrow_mut() = Some(fx.clone()));
        fx
    }

    /// The grid's pulse when a verdict lands: green for a good one, pink for a bad one, none
    /// for one in between.
    pub fn pulse(&self, tone: Tone) {
        let colour = match tone {
            Tone::Good => GREEN,
            Tone::Bad => PINK,
            Tone::Mid => return,
        };
        let mut now = self.layer.now.borrow_mut();
        if now.reduced {
            return;
        }
        now.pulse = Some((colour, clock()));
        drop(now);
        self.layer.wake();
    }

    /// Throws a burst of particles from the centre of `at`.
    pub fn burst(&self, kind: Burst, at: &Element) {
        let layer = &self.layer;
        let mut now = layer.now.borrow_mut();
        // No pen, no particles; and none for a visitor who asked for less motion, or one who
        // cannot see the stage.
        if now.reduced || layer.pen.is_none() || !layer.may_run(&now) {
            return;
        }
        let (stage, at) = (layer.stage.get_bounding_client_rect(), at.get_bounding_client_rect());
        let x = at.left() + at.width() / 2.0 - stage.left();
        let y = at.top() + at.height() / 2.0 - stage.top();
        let stepped = now.stepped;
        now.sim.burst(kind, x as f32, y as f32, stepped);
        now.bursts += 1;
        let bursts = now.bursts;
        drop(now);
        layer.say("data-bursts", &bursts.to_string());
        layer.wake();
    }

    /// Shows or hides the readout: frames a second, and how many particles are alive.
    pub fn set_readout(&self, on: bool) {
        let mut now = self.layer.now.borrow_mut();
        now.readout = on;
        now.frames = 0;
        now.counted_from = clock();
        let alive = now.sim.live().len();
        drop(now);
        self.layer.readout.set_hidden(!on);
        self.layer.readout.set_text_content(Some(&readout(0, alive)));
    }
}

impl Layer {
    /// Sets one of the stage's attributes, which the style sheet and the tests read.
    fn say(&self, name: &str, value: &str) {
        let _ = self.stage.set_attribute(name, value);
    }

    fn say_motion(&self) {
        let now = self.now.borrow();
        self.say("data-motion", if now.reduced { "reduced" } else if now.stepped { "stepped" } else { "full" });
    }

    /// Whether frames may be drawn: not for reduced motion, a hidden page, or a stage that is
    /// out of view.
    fn may_run(&self, now: &Now) -> bool {
        !now.reduced && now.in_view && !self.stage.owner_document().is_some_and(|page| page.hidden())
    }

    /// Starts the loop, if it may run and is not running.
    fn wake(self: &Rc<Self>) {
        let mut now = self.now.borrow_mut();
        if now.running || !self.may_run(&now) {
            return;
        }
        now.running = true;
        // The time since the last frame is a pause, not a slow frame.
        now.last = None;
        drop(now);
        self.next_frame();
    }

    fn next_frame(self: &Rc<Self>) {
        if self.tick.borrow().is_none() {
            let layer = self.clone();
            *self.tick.borrow_mut() = Some(Closure::new(move |time: f64| layer.frame(time)));
        }
        if let Some(tick) = self.tick.borrow().as_ref() {
            let _ = window().request_animation_frame(tick.as_ref().unchecked_ref());
        }
    }

    /// One frame, at `time` on the page's clock.
    fn frame(self: &Rc<Self>, time: f64) {
        let mut now = self.now.borrow_mut();
        if !self.may_run(&now) {
            now.running = false;
            return;
        }
        let gap = now.last.map(|last| time - last);
        now.last = Some(time);
        let mut stepped_down = false;
        if let Some(gap) = gap {
            stepped_down = now.watch.frame(gap);
            now.stepped |= stepped_down;
            // After a long gap the particles move on by a frame's worth, and do not jump.
            now.sim.step(gap.clamp(0.0, 50.0) as f32);
        }

        // The pulse fades from full to nothing. The frame after it ends draws the grid plain.
        let mut amount = 0.0;
        let mut colour = GREEN;
        if let Some((of, began)) = now.pulse {
            let through = (time - began) / PULSE_MS;
            if through >= 1.0 {
                now.pulse = None;
                now.stale = true;
            } else {
                colour = of;
                amount = (1.0 - through.max(0.0)).powi(2) as f32;
            }
        }
        let lively = now.pulse.is_some() || !now.sim.live().is_empty();
        let due = if now.stepped { now.pulse.is_some() } else { lively || time - now.grid_at >= IDLE_FRAME_MS - 2.0 };
        if due || now.stale {
            self.draw_grid(&now, time, colour, amount);
            now.grid_at = time;
            now.stale = false;
        }

        if let Some(pen) = &self.pen {
            let alive = !now.sim.live().is_empty();
            if alive || now.painted {
                pen.clear_rect(0.0, 0.0, now.width, now.height);
                draw::paint(pen, now.sim.live());
                now.painted = alive;
            }
        }

        now.frames += 1;
        if now.readout && time - now.counted_from >= READOUT_MS {
            let per_second = f64::from(now.frames) * 1000.0 / (time - now.counted_from);
            self.readout.set_text_content(Some(&readout(per_second.round() as u32, now.sim.live().len())));
            now.frames = 0;
            now.counted_from = time;
        }
        drop(now);
        if stepped_down {
            self.say_motion();
        }
        self.next_frame();
    }

    /// Draws the grid, or gives it up if the browser has taken the graphics context away.
    fn draw_grid(&self, now: &Now, time: f64, colour: [f32; 3], amount: f32) {
        let lost = match self.grid.borrow().as_ref() {
            None => return,
            Some(grid) if grid.lost() => true,
            Some(grid) => {
                // A visitor who asked for less motion gets the grid as it is at the start.
                let slide = if now.reduced { 0.0 } else { (time / 1000.0 * DRIFT).fract() };
                grid.draw(self.behind.width() as i32, self.behind.height() as i32, slide as f32, colour, amount);
                false
            }
        };
        if lost {
            self.lose_grid();
        }
    }

    /// The graphics context is gone: the stage keeps its still background from here on.
    fn lose_grid(&self) {
        self.grid.borrow_mut().take();
        self.say("data-grid", "still");
    }

    /// Sizes the canvases to the stage, and draws the grid on its new canvas.
    fn fit(&self) {
        let mut now = self.now.borrow_mut();
        let (width, height) = (f64::from(self.stage.client_width()), f64::from(self.stage.client_height()));
        let scale = canvas_scale(width, height, window().device_pixel_ratio());
        if (width, height, scale) == (now.width, now.height, now.scale) || width == 0.0 || height == 0.0 {
            return;
        }
        (now.width, now.height, now.scale) = (width, height, scale);
        for canvas in [&self.behind, &self.over] {
            // Setting a canvas's size clears it.
            canvas.set_width((width * scale).round() as u32);
            canvas.set_height((height * scale).round() as u32);
        }
        if let Some(pen) = &self.pen {
            // From here on the pen works in CSS pixels.
            let _ = pen.set_transform(scale, 0.0, 0.0, scale, 0.0, 0.0);
        }
        now.painted = false;
        // Setting its size emptied the grid's canvas. The grid is drawn again at once, so that
        // the frame the browser paints next has it; the loop's next frame draws it as it should
        // be then (with a pulse, if one is on). Where the loop is not running (reduced motion),
        // this is the grid's one drawing.
        let time = if now.running { now.last.unwrap_or(0.0) } else { 0.0 };
        self.draw_grid(&now, time, GREEN, 0.0);
        now.stale = now.running;
    }

    /// Listens for what starts, stops or resizes the layer. The listeners live as long as the
    /// page does.
    fn listen(self: &Rc<Self>) {
        let page = self.stage.owner_document().expect("the stage is in a page");

        // The page is shown again.
        let layer = self.clone();
        let shown = Closure::<dyn FnMut()>::new(move || layer.wake()).into_js_value();
        let _ = page.add_event_listener_with_callback("visibilitychange", shown.unchecked_ref());

        // The stage comes into view, or leaves it.
        let layer = self.clone();
        let seen = Closure::<dyn FnMut(js_sys::Array)>::new(move |entries: js_sys::Array| {
            let Ok(entry) = entries.get(entries.length().saturating_sub(1)).dyn_into::<IntersectionObserverEntry>() else { return };
            layer.now.borrow_mut().in_view = entry.is_intersecting();
            layer.wake();
        })
        .into_js_value();
        if let Ok(watcher) = IntersectionObserver::new(seen.unchecked_ref()) {
            watcher.observe(&self.stage);
        }

        // The stage changes size: a phone is turned, or a result makes the stage taller.
        let layer = self.clone();
        let resized = Closure::<dyn FnMut()>::new(move || layer.fit()).into_js_value();
        if let Ok(watcher) = ResizeObserver::new(resized.unchecked_ref()) {
            watcher.observe(&self.stage);
        }

        // The visitor changes their mind about motion while the page is open.
        if let Some(media) = &self.media {
            let layer = self.clone();
            let changed = Closure::<dyn FnMut()>::new(move || layer.motion_changed()).into_js_value();
            let _ = media.add_event_listener_with_callback("change", changed.unchecked_ref());
        }

        // The browser takes the graphics context away (Safari does, for a page in the background).
        let layer = self.clone();
        let lost = Closure::<dyn FnMut()>::new(move || layer.lose_grid()).into_js_value();
        let _ = self.behind.add_event_listener_with_callback("webglcontextlost", lost.unchecked_ref());
    }

    fn motion_changed(self: &Rc<Self>) {
        let mut now = self.now.borrow_mut();
        now.reduced = self.media.as_ref().is_some_and(MediaQueryList::matches);
        if now.reduced {
            // Everything stops where it is: no particles, no pulse, and the grid as at the start.
            now.sim = Sim::new(1);
            now.pulse = None;
            now.painted = false;
            if let Some(pen) = &self.pen {
                pen.clear_rect(0.0, 0.0, now.width, now.height);
            }
            self.draw_grid(&now, 0.0, GREEN, 0.0);
        }
        drop(now);
        self.say_motion();
        self.wake();
    }
}

/// The readout's text.
fn readout(frames_a_second: u32, particles: usize) -> String {
    format!("{frames_a_second} fps · {particles} particle{}", if particles == 1 { "" } else { "s" })
}

fn window() -> web_sys::Window {
    web_sys::window().expect("a page has a window")
}

/// The time on the clock that the browser's frames use.
fn clock() -> f64 {
    window().performance().map_or(0.0, |clock| clock.now())
}
