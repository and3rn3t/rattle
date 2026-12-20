//! The neon grid: a floor of glowing lines running to a horizon, drawn by a fragment shader
//! on the visitor's graphics card (WebGL 2). One triangle covers the canvas, and the shader
//! works out every pixel's colour from where it is, the time, and the pulse.

use wasm_bindgen::prelude::*;
use web_sys::{HtmlCanvasElement, WebGl2RenderingContext as Gl, WebGlProgram, WebGlShader, WebGlUniformLocation};

/// One triangle that covers the whole canvas, made from the vertex's number alone.
const VERTEX: &str = "#version 300 es
void main() {
  vec2 corner = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}";

/// The floor. Below the horizon, a pixel's height gives its depth; the grid is drawn in the
/// floor's own coordinates, so its lines meet at the horizon. `slide` (0 to 1) moves the floor
/// one square towards the player. The colours are the palette's cyan and violet; `pulse` is the verdict's colour.
const FRAGMENT: &str = "#version 300 es
precision highp float;
uniform vec2 size;
uniform float slide;
uniform vec3 pulse;
uniform float amount;
out vec4 colour;
const vec3 CYAN = vec3(0.133, 0.827, 0.933);
const vec3 VIOLET = vec3(0.659, 0.333, 0.969);
const float HORIZON = 0.64;
void main() {
  vec2 at = vec2((gl_FragCoord.x - 0.5 * size.x) / size.y, gl_FragCoord.y / size.y);
  float below = HORIZON - at.y;
  float light = 0.0;
  if (below > 0.0) {
    float depth = 0.3 / below;
    vec2 floor_at = vec2(at.x * depth * 3.2, depth * 1.5 + slide);
    vec2 to_line = abs(fract(floor_at - 0.5) - 0.5) / fwidth(floor_at);
    float nearest = min(to_line.x, to_line.y);
    float line = 1.0 - min(nearest, 1.0);
    float glow = exp(-nearest * 0.3) * 0.35;
    light = (line + glow) * smoothstep(0.0, 0.22, below);
  }
  float edge = exp(-abs(at.y - HORIZON) * 36.0);
  vec3 lines = mix(mix(VIOLET, CYAN, clamp(below * 2.4, 0.0, 1.0)), pulse, amount);
  float strength = clamp(light * (0.5 + amount) + edge * (0.35 + 0.65 * amount), 0.0, 1.0);
  colour = vec4(lines * strength, strength);
}";

/// The grid on its canvas.
pub struct Grid {
    gl: Gl,
    size: Option<WebGlUniformLocation>,
    slide: Option<WebGlUniformLocation>,
    pulse: Option<WebGlUniformLocation>,
    amount: Option<WebGlUniformLocation>,
}

impl Grid {
    /// The grid for a canvas, if this browser has WebGL 2 and takes the shader.
    pub fn new(canvas: &HtmlCanvasElement) -> Option<Grid> {
        // The grid is a background: it needs no depth, no smoothing, and not the fast graphics card.
        let options = js_sys::Object::new();
        for (name, value) in [("antialias", JsValue::FALSE), ("depth", JsValue::FALSE), ("stencil", JsValue::FALSE), ("powerPreference", "low-power".into())] {
            js_sys::Reflect::set(&options, &name.into(), &value).ok()?;
        }
        let gl: Gl = canvas.get_context_with_context_options("webgl2", &options).ok()??.dyn_into().ok()?;
        let program = link(&gl)?;
        gl.use_program(Some(&program));
        let at = |name| gl.get_uniform_location(&program, name);
        let (size, slide, pulse, amount) = (at("size"), at("slide"), at("pulse"), at("amount"));
        Some(Grid { gl, size, slide, pulse, amount })
    }

    /// Whether the browser has taken the graphics context away.
    pub fn lost(&self) -> bool {
        self.gl.is_context_lost()
    }

    /// Draws the grid on a canvas of `width` by `height` pixels, slid `slide` of a square
    /// towards the player, with `amount` (0 to 1) of the colour `pulse` mixed in.
    pub fn draw(&self, width: i32, height: i32, slide: f32, pulse: [f32; 3], amount: f32) {
        let gl = &self.gl;
        gl.viewport(0, 0, width, height);
        gl.uniform2f(self.size.as_ref(), width as f32, height as f32);
        gl.uniform1f(self.slide.as_ref(), slide);
        gl.uniform3f(self.pulse.as_ref(), pulse[0], pulse[1], pulse[2]);
        gl.uniform1f(self.amount.as_ref(), amount);
        gl.clear_color(0.0, 0.0, 0.0, 0.0);
        gl.clear(Gl::COLOR_BUFFER_BIT);
        gl.draw_arrays(Gl::TRIANGLES, 0, 3);
    }
}

fn link(gl: &Gl) -> Option<WebGlProgram> {
    let program = gl.create_program()?;
    gl.attach_shader(&program, &compile(gl, Gl::VERTEX_SHADER, VERTEX)?);
    gl.attach_shader(&program, &compile(gl, Gl::FRAGMENT_SHADER, FRAGMENT)?);
    gl.link_program(&program);
    gl.get_program_parameter(&program, Gl::LINK_STATUS).as_bool()?.then_some(program)
}

fn compile(gl: &Gl, kind: u32, source: &str) -> Option<WebGlShader> {
    let shader = gl.create_shader(kind)?;
    gl.shader_source(&shader, source);
    gl.compile_shader(&shader);
    gl.get_shader_parameter(&shader, Gl::COMPILE_STATUS).as_bool()?.then_some(shader)
}
