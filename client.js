/* Client half of the New Year easter egg.
 *
 * Everything visual after the click stays in the browser:
 *   - Countdown: a 10-to-1 New Year countdown over the dark backdrop. Auto starts it
 *     10 seconds before local midnight; previews always start with the same countdown.
 *   - Stage 1: a WebGL fireworks show with a giant two-line "happy new yenr!" title
 *     whose breathing scale and glow are driven in real time by the drum hits of
 *     the soundtrack (low-frequency energy from an AnalyserNode beat envelope).
 *   - Stage 2 (years ...6 -> ...7 only, or when previewing): a WebGL stick figure
 *     takes the 6 out of 2026 into its left hand and holds a 7 in its right hand,
 *     both at chest height in front of the body. Then they do the 67 meme gesture: the 7 side rises and falls first, then
 *     the 6 side rises and falls, alternating. Both sides reach exactly the same
 *     peak height, so the 6 never rises above the 7. Finally the 6 is thrown
 *     away and the 7 is put in its place: 2027.
 *   - Soundtrack: the direct NetEase Music M4A link the user supplied, proxied
 *     by the Host half of this plugin (with the Bilibili video's audio as a
 *     fallback). It plays through a hidden Audio object; no music-player or
 *     webpage UI is ever shown.
 *   - Extra synthesized thumps/crackles layer on top of the soundtrack.
 *
 * Registered into DSH: Settings page (`settings.section`) plus a frame-wide
 * overlay (`shell.overlay`) that renders nothing until a show is active.
 */
window.__ModuleLoader__.load({
  id: '@local/new-year-easter-egg',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useId, useRef, useState } = React

    const NS = 'newYearEasterEgg'
    const ROUTE_PREFIX = '/new-year-easter-egg'
    const COUNTDOWN_MS = 10000
    const SHOW1_MS = 9000
    const STAGE2_MS = 12700
    const AUTO_KEY = 'dsh-new-year-easter-egg-auto-year'

    /* ------------------------------------------------------------------ */
    /* Dictionaries (visible UI text goes through ctx.locale)              */
    /* ------------------------------------------------------------------ */

    const zh = {
      nav: '新年彩蛋',
      title: '新年彩蛋',
      banner: 'happy new yenr!',
      countdownLabel: '新年倒计时',
      tagline: '每年 1 月 1 日，为 DSH 放一场烟花。',
      description: '每年 1 月 1 日自动触发：先来 10 秒静音的新年倒计时，倒计时结束才播放音频；随后 WebGL 烟花和巨大的 happy new yenr! 标题一起登场，音频在后台播放（只播声音，不显示任何网页或播放器界面），模型也会被提醒对你说 happy new yenr happy new yenr。到了 2026→2027、2036→2037 这类跨年，还会进入第二阶段：火柴人把 2026 的 6 拿在左手、7 拿在右手，举在胸前，然后像 67 梗的手势那样，7 先抬上去再放下，接着 6 抬上去再放下，两边轮流在胸前上下摆动；两边抬到同样高，6 不会高过 7。最后把 6 扔掉，把 7 换上去，变成 2027。',
      scheduleTitle: '自动触发',
      statusOnNewYear: '今天是 1 月 1 日，新年彩蛋正在生效。',
      statusPreview: '预览生效中：模型的新年提醒已生效。',
      statusIdle: '今天不是元旦，彩蛋在休息。',
      nextLabel: '下一次自动触发',
      previewTitle: '预览',
      previewBody: '点击后先进入 10 秒倒计时（倒计时期间静音），倒计时结束才开始播放音乐；随后完整彩蛋登场：烟花、音效、火柴人 67 换字依次播放，同时让模型主动给你发送 happy new yenr happy new yenr。预览时火柴人阶段一定会出现，方便随时检查；自动触发时它只在 2026→2027、2036→2037 这类跨年出现。',
      previewButton: '预览完整彩蛋',
      previewStickmanButton: '只看火柴人 67',
      previewing: '彩蛋播放中…',
      previewOk: '彩蛋正在播放，模型会主动发送 happy new yenr happy new yenr。',
      previewFail: '画面已开始播放，但模型提醒没能开启：',
      skip: '跳过',
      skipHint: '点击「跳过」或按 Esc 结束',
      reminderActive: '模型的新年提醒已生效',
      reminderFailed: '模型提醒没能开启：',
      noAgent: '当前对话没有可唤醒的模型，模型没能主动发祝福',
      enableSound: '开启声音',
      audioFailed: '彩蛋音频暂时加载失败，已保留烟花音效',
      overlayLabel: '新年彩蛋',
      fallbackTitle: 'happy new yenr!',
      fallbackSwap: '2026 → 2027',
      noWebgl: '当前环境不支持 WebGL，已切换为静态画面。',
      note: '自动触发的节目：跨年前 10 秒开始倒计时，零点准时放烟花；普通年份只有烟花与音频，年份从 …6 跨到 …7 时（26-27、36-37、46-47……）会接着播放火柴人 67 换字。音频使用指定的直链 M4A，只播放声音，不显示播放器或网页界面。',
    }

    const en = {
      nav: 'New Year easter egg',
      title: 'New Year easter egg',
      banner: 'happy new yenr!',
      countdownLabel: 'New Year countdown',
      tagline: 'A little fireworks show for DSH every January 1.',
      description: 'Every January 1 the easter egg fires automatically: a silent 10-second New Year countdown comes first, and only after it ends does the music start; then WebGL fireworks and a huge happy new yenr! title arrive, the soundtrack plays in the background as sound only with no webpage or player UI, and the model proactively says happy new yenr happy new yenr to you. When a year ending in 6 rolls over into one ending in 7 (2026 to 2027, 2036 to 2037, and so on), a second stage follows: a stick figure takes the 6 from 2026 into its left hand and holds a 7 in its right hand, both in front of its chest. It then does the 67 meme gesture: the 7 side goes up and down first, then the 6 side goes up and down, alternating at chest height, with both sides reaching exactly the same peak height so the 6 never rises above the 7. Finally the 6 is thrown away and the 7 is put in its place: 2027.',
      scheduleTitle: 'Automatic trigger',
      statusOnNewYear: 'It is January 1 - the New Year easter egg is active today.',
      statusPreview: 'Preview active: the model\'s New Year reminder is in effect.',
      statusIdle: 'It is not New Year\'s Day - the easter egg is resting.',
      nextLabel: 'Next automatic trigger',
      previewTitle: 'Preview',
      previewBody: 'Start with a silent 10-second countdown; the music begins only when the countdown ends. Then the whole easter egg plays: fireworks, sound and the stick figure 67 swap follow one another, and the model proactively sends you happy new yenr happy new yenr. Previews always include the stick-figure stage so you can check it any time; automatic triggers show it only for 2026 to 2027, 2036 to 2037 and so on.',
      previewButton: 'Preview full show',
      previewStickmanButton: 'Stick figure 67 only',
      previewing: 'Show is playing…',
      previewOk: 'The show is playing and the model will proactively send happy new yenr happy new yenr.',
      previewFail: 'The show started, but the model reminder could not be enabled:',
      skip: 'Skip',
      skipHint: 'Press Skip or Esc to end',
      reminderActive: 'The model reminder is active',
      reminderFailed: 'The model reminder could not be enabled: ',
      noAgent: 'The current conversation has no live model to wake, so it did not send the proactive greeting',
      enableSound: 'Enable sound',
      audioFailed: 'The easter egg audio failed to load; firework sound effects remain',
      overlayLabel: 'New Year easter egg',
      fallbackTitle: 'happy new yenr!',
      fallbackSwap: '2026 → 2027',
      noWebgl: 'WebGL is unavailable here; showing a static picture instead.',
      note: 'Automatic programme: the countdown starts 10 seconds before New Year and fireworks begin exactly at midnight. Ordinary years show only the fireworks and audio. Years rolling over from …6 to …7 (26-27, 36-37, 46-47 and so on) continue with the stick-figure 67 swap. The audio is the supplied direct M4A link; only sound is played, never the player UI.',
    }

    /* ------------------------------------------------------------------ */
    /* Small utilities                                                     */
    /* ------------------------------------------------------------------ */

    function clamp(value, lo, hi) {
      return Math.max(lo, Math.min(hi, value))
    }
    function lerp(a, b, k) {
      return a + (b - a) * k
    }
    function smoothstep(edge0, edge1, x) {
      const k = clamp((x - edge0) / (edge1 - edge0 || 1e-6), 0, 1)
      return k * k * (3 - 2 * k)
    }
    function easeOutCubic(k) {
      const p = 1 - clamp(k, 0, 1)
      return 1 - p * p * p
    }
    function easeInCubic(k) {
      const p = clamp(k, 0, 1)
      return p * p * p
    }
    function easeInOutCubic(k) {
      const p = clamp(k, 0, 1)
      return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2
    }
    function easeOutBack(k) {
      const p = clamp(k, 0, 1)
      const c1 = 1.70158
      const c3 = c1 + 1
      return 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2)
    }
    function easeOutQuad(k) {
      const p = 1 - clamp(k, 0, 1)
      return 1 - p * p
    }
    function quadraticBezier(p0, c, p1, k) {
      const u = 1 - k
      return [
        u * u * p0[0] + 2 * u * k * c[0] + k * k * p1[0],
        u * u * p0[1] + 2 * u * k * c[1] + k * k * p1[1],
      ]
    }
    function isNewYearDay(date) {
      return date.getMonth() === 0 && date.getDate() === 1
    }
    function nextNewYear(date) {
      const year = date.getFullYear()
      const thisYear = new Date(year, 0, 1, 0, 0, 0, 0)
      return date.getTime() < thisYear.getTime() ? thisYear : new Date(year + 1, 0, 1, 0, 0, 0, 0)
    }
    function formatDate(date) {
      try {
        const lang = (typeof document !== 'undefined' && document.documentElement.lang) || 'zh-CN'
        return new Intl.DateTimeFormat(lang, {
          year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
        }).format(date)
      } catch {
        return date.toLocaleString()
      }
    }
    /** The stick-figure stage belongs to transitions ...6 -> ...7: 2026-2027, 2036-2037, ... */
    function isSixToSevenNewYear(date) {
      return isNewYearDay(date) && date.getFullYear() % 10 === 7
    }

    function createBus() {
      const listeners = new Set()
      return {
        subscribe(listener) {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
        emit(detail) {
          for (const listener of Array.from(listeners)) {
            try { listener(detail) } catch { /* one listener must not break the others */ }
          }
        },
      }
    }

    async function readJson(response) {
      let data = null
      try { data = await response.json() } catch { /* not JSON */ }
      return data
    }

    function fetchStatus() {
      return fetch(ROUTE_PREFIX + '/status', { credentials: 'same-origin', cache: 'no-store' })
        .then(async (response) => {
          const data = await readJson(response)
          if (!response.ok) throw new Error((data && data.error) || ('HTTP ' + response.status))
          return data
        })
    }

    function requestPreview(sessionId) {
      return fetch(ROUTE_PREFIX + '/preview', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(sessionId ? { sessionId } : {}),
      }).then(async (response) => {
        const data = await readJson(response)
        if (!response.ok) throw new Error((data && data.error) || ('HTTP ' + response.status))
        if (!data || data.ok !== true) throw new Error('unexpected response')
        return data
      })
    }

    /** Automatic Jan 1 trigger: ask the Host to wake the model for its proactive greeting too. */
    function notifyAutoTrigger(sessionId) {
      return fetch(ROUTE_PREFIX + '/trigger', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ source: 'auto', ...(sessionId ? { sessionId } : {}) }),
      }).then(async (response) => {
        const data = await readJson(response)
        if (!response.ok) throw new Error((data && data.error) || ('HTTP ' + response.status))
        return data
      })
    }

    /* ------------------------------------------------------------------ */
    /* WebGL: shared shaders and helpers                                   */
    /* ------------------------------------------------------------------ */

    const PARTICLE_VS = [
      'attribute vec2 a_pos;',
      'attribute vec4 a_color;',
      'uniform vec2 u_res;',
      'varying vec4 v_color;',
      'void main() {',
      '  vec2 clip = vec2(a_pos.x / u_res.x * 2.0 - 1.0, 1.0 - a_pos.y / u_res.y * 2.0);',
      '  gl_Position = vec4(clip, 0.0, 1.0);',
      '  v_color = a_color;',
      '}',
    ].join('\n')

    const PARTICLE_FS = [
      'precision mediump float;',
      'varying vec4 v_color;',
      'void main() {',
      '  gl_FragColor = vec4(v_color.rgb * v_color.a, v_color.a);',
      '}',
    ].join('\n')

    /* Sprite shader: textured quads used by the stage-1 title and stage-2 digits. */
    const SPRITE_VS = [
      'attribute vec2 a_unit;',
      'uniform vec2 u_res;',
      'uniform vec2 u_center;',
      'uniform vec2 u_half;',
      'uniform float u_scale;',
      'uniform float u_angle;',
      'varying vec2 v_uv;',
      'void main() {',
      '  vec2 p = a_unit * u_half;',
      '  float c = cos(u_angle);',
      '  float s = sin(u_angle);',
      '  vec2 rp = vec2(p.x * c - p.y * s, p.x * s + p.y * c);',
      '  vec2 pos = u_center + rp * u_scale;',
      '  gl_Position = vec4(pos.x / u_res.x * 2.0 - 1.0, 1.0 - pos.y / u_res.y * 2.0, 0.0, 1.0);',
      '  v_uv = a_unit * 0.5 + 0.5;',
      '}',
    ].join('\n')

    const SPRITE_FS = [
      'precision mediump float;',
      'varying vec2 v_uv;',
      'uniform sampler2D u_tex;',
      'uniform vec3 u_tint;',
      'uniform float u_alpha;',
      'uniform float u_shimmer;',
      'uniform float u_time;',
      'void main() {',
      '  vec4 c = texture2D(u_tex, v_uv);',
      '  float sweep = 1.0 + u_shimmer * 0.16 * sin(v_uv.x * 26.0 - u_time * 3.2);',
      '  vec3 col = c.rgb * u_tint * sweep;',
      '  float a = c.a * u_alpha;',
      '  gl_FragColor = vec4(col * a, a);',
      '}',
    ].join('\n')

    const SPRITE_QUAD = new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1])

    function compileShader(gl, type, source) {
      const shader = gl.createShader(type)
      if (!shader) throw new Error('createShader failed')
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(shader)
        gl.deleteShader(shader)
        throw new Error('shader compile failed: ' + log)
      }
      return shader
    }

    function createProgram(gl, vsSource, fsSource) {
      const vs = compileShader(gl, gl.VERTEX_SHADER, vsSource)
      let fs = null
      try {
        fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSource)
        const program = gl.createProgram()
        if (!program) throw new Error('createProgram failed')
        gl.attachShader(program, vs)
        gl.attachShader(program, fs)
        gl.linkProgram(program)
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
          const log = gl.getProgramInfoLog(program)
          gl.deleteProgram(program)
          throw new Error('program link failed: ' + log)
        }
        return program
      } finally {
        gl.deleteShader(vs)
        if (fs) gl.deleteShader(fs)
      }
    }

    function createGlContext(canvas) {
      const attrs = { alpha: true, antialias: true, premultipliedAlpha: true, depth: false, stencil: false }
      return canvas.getContext('webgl', attrs) || canvas.getContext('experimental-webgl', attrs)
    }

    function uploadCanvasTexture(gl, sourceCanvas, mipmap) {
      const texture = gl.createTexture()
      gl.bindTexture(gl.TEXTURE_2D, texture)
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sourceCanvas)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      if (mipmap) {
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
        gl.generateMipmap(gl.TEXTURE_2D)
      } else {
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
      }
      return texture
    }

    /* ------------------------------------------------------------------ */
    /* WebGL: stage 1 - fireworks + giant title                            */
    /* ------------------------------------------------------------------ */

    const TITLE_FONT = '"Arial Black", "Segoe UI Black", "Impact", "Microsoft YaHei", "PingFang SC", sans-serif'
    const TITLE_LINE_1 = 'happy new'
    const TITLE_LINE_2 = 'yenr!'

    function createTitleTexture(gl) {
      const canvas = document.createElement('canvas')
      canvas.width = 2048
      canvas.height = 1024
      const c = canvas.getContext('2d')
      if (!c) return null
      const setFont = (size) => { c.font = '900 ' + size + 'px ' + TITLE_FONT }

      setFont(310)
      let width1 = c.measureText(TITLE_LINE_1).width
      let size1 = width1 > 1760 ? Math.floor(310 * 1760 / width1) : 310
      setFont(size1)
      width1 = c.measureText(TITLE_LINE_1).width
      let size2 = 438
      setFont(size2)
      let width2 = c.measureText(TITLE_LINE_2).width
      if (width2 > 1500) {
        size2 = Math.floor(438 * 1500 / width2)
        setFont(size2)
        width2 = c.measureText(TITLE_LINE_2).width
      }
      const y1 = 318
      const y2 = 660

      const gradient = c.createLinearGradient(140, 0, 1908, 0)
      gradient.addColorStop(0, '#ffe66b')
      gradient.addColorStop(0.2, '#ffb347')
      gradient.addColorStop(0.4, '#ff7ab8')
      gradient.addColorStop(0.6, '#c78bff')
      gradient.addColorStop(0.8, '#66d9ff')
      gradient.addColorStop(1, '#9dffcf')

      const drawBoth = () => {
        setFont(size1)
        c.fillText(TITLE_LINE_1, 1024, y1)
        setFont(size2)
        c.fillText(TITLE_LINE_2, 1024, y2)
      }

      c.save()
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      c.fillStyle = gradient
      c.shadowColor = 'rgba(255, 170, 70, 0.95)'
      c.shadowBlur = 46
      drawBoth()
      drawBoth()
      c.shadowColor = 'rgba(255, 80, 170, 0.72)'
      c.shadowBlur = 82
      drawBoth()
      c.shadowColor = 'transparent'
      c.shadowBlur = 0
      drawBoth()
      drawBoth()
      c.restore()
      return uploadCanvasTexture(gl, canvas, true)
    }

    function startFireworks(canvas, options) {
      const opts = options || {}
      let gl = null
      try { gl = createGlContext(canvas) } catch { gl = null }
      if (!gl) return null

      let particleProg = null
      let spriteProg = null
      let textTexture = null
      try {
        particleProg = createProgram(gl, PARTICLE_VS, PARTICLE_FS)
        spriteProg = createProgram(gl, SPRITE_VS, SPRITE_FS)
        textTexture = createTitleTexture(gl)
        if (!textTexture) throw new Error('title texture unavailable')
      } catch (error) {
        try { console.warn('[new-year-easter-egg] WebGL stage 1 unavailable:', error) } catch { /* ignore */ }
        return null
      }

      const pPos = gl.getAttribLocation(particleProg, 'a_pos')
      const pCol = gl.getAttribLocation(particleProg, 'a_color')
      const pRes = gl.getUniformLocation(particleProg, 'u_res')
      const sUnit = gl.getAttribLocation(spriteProg, 'a_unit')
      const sRes = gl.getUniformLocation(spriteProg, 'u_res')
      const sCenter = gl.getUniformLocation(spriteProg, 'u_center')
      const sHalf = gl.getUniformLocation(spriteProg, 'u_half')
      const sScale = gl.getUniformLocation(spriteProg, 'u_scale')
      const sAngle = gl.getUniformLocation(spriteProg, 'u_angle')
      const sTex = gl.getUniformLocation(spriteProg, 'u_tex')
      const sTint = gl.getUniformLocation(spriteProg, 'u_tint')
      const sAlpha = gl.getUniformLocation(spriteProg, 'u_alpha')
      const sShimmer = gl.getUniformLocation(spriteProg, 'u_shimmer')
      const sTime = gl.getUniformLocation(spriteProg, 'u_time')

      const vertexBuffer = gl.createBuffer()
      const quadBuffer = gl.createBuffer()
      gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer)
      gl.bufferData(gl.ARRAY_BUFFER, SPRITE_QUAD, gl.STATIC_DRAW)

      const MAX_VERTS = 90000
      const vertexData = new Float32Array(MAX_VERTS * 6)

      const palette = [
        [[1.0, 0.84, 0.38], [1.0, 0.62, 0.28]],
        [[1.0, 0.36, 0.58], [1.0, 0.72, 0.84]],
        [[0.36, 0.86, 1.0], [0.68, 0.93, 1.0]],
        [[0.72, 0.5, 1.0], [1.0, 0.45, 0.84]],
        [[0.5, 1.0, 0.64], [1.0, 0.94, 0.55]],
        [[1.0, 1.0, 0.92], [1.0, 0.8, 0.45]],
        [[1.0, 0.55, 0.26], [1.0, 0.86, 0.4]],
      ]
      const burstTypes = ['peony', 'chrysanthemum', 'ring', 'willow', 'peony', 'chrysanthemum']

      let width = 1
      let height = 1
      let scale = 1
      let particles = []
      let drumBreath = 0
      let disposed = false
      let raf = 0
      let last = 0
      let startedAt = 0
      let nextLaunch = 0.14
      let launchEnd = SHOW1_MS / 1000 - 2.15
      let launched = 0

      function resize() {
        const dpr = Math.min(window.devicePixelRatio || 1, 2)
        width = Math.max(1, window.innerWidth)
        height = Math.max(1, window.innerHeight)
        canvas.width = Math.max(1, Math.round(width * dpr))
        canvas.height = Math.max(1, Math.round(height * dpr))
        scale = clamp(height / 900, 0.62, 1.6)
      }
      resize()
      window.addEventListener('resize', resize)

      function addSpark(x, y, vx, vy, life, size, color, drag, gravity, trail, flicker, phase) {
        particles.push({
          x, y, vx, vy, life, maxLife: life, size,
          r: color[0], g: color[1], b: color[2],
          drag, gravity, trail,
          flicker: flicker || 0, phase: phase || 0,
        })
      }

      function explode(x, y, type) {
        const S = scale
        const pal = palette[Math.floor(Math.random() * palette.length)]
        const altPal = palette[Math.floor(Math.random() * palette.length)]
        const maxSpeed = (type === 'willow' ? 265 : 305) * S
        const rand = Math.random

        if (type === 'ring') {
          const n = 132
          const rot = (rand() - 0.5) * 0.7
          const tilt = 0.42 + rand() * 0.5
          const speed = (225 + rand() * 40) * S
          const cr = Math.cos(rot)
          const sr = Math.sin(rot)
          for (let i = 0; i < n; i++) {
            const a = (Math.PI * 2 * i) / n + rand() * 0.02
            const v = speed * (0.96 + rand() * 0.08)
            const vx0 = Math.cos(a) * v
            const vy0 = Math.sin(a) * v * tilt
            addSpark(x, y, vx0 * cr - vy0 * sr, vx0 * sr + vy0 * cr, 1.25 + rand() * 0.6,
              2.1 + rand() * 1.3, pal[0], 1.85, 46 * S, 0.052 + rand() * 0.02, 0, 0)
          }
        } else if (type === 'willow') {
          const n = 150
          const gold = [[1.0, 0.82, 0.36], [1.0, 0.9, 0.56], [1.0, 0.68, 0.28]]
          for (let i = 0; i < n; i++) {
            const a = rand() * Math.PI * 2
            const v = maxSpeed * (0.22 + 0.78 * Math.sqrt(rand()))
            addSpark(x, y, Math.cos(a) * v, Math.sin(a) * v, 2.1 + rand() * 1.1,
              1.8 + rand() * 1.2, gold[i % gold.length], 1.35, 132 * S, 0.07 + rand() * 0.03,
              rand() < 0.5 ? 16 + rand() * 16 : 0, rand() * 6.28)
          }
        } else if (type === 'chrysanthemum') {
          const outer = 172
          for (let i = 0; i < outer; i++) {
            const a = (Math.PI * 2 * i) / outer + (rand() - 0.5) * 0.05
            const v = maxSpeed * (0.84 + rand() * 0.22)
            addSpark(x, y, Math.cos(a) * v, Math.sin(a) * v, 1.35 + rand() * 0.8,
              1.8 + rand() * 1.4, pal[0], 1.6, 62 * S, 0.06 + rand() * 0.025,
              rand() < 0.3 ? 18 + rand() * 16 : 0, rand() * 6.28)
          }
          const inner = 96
          const innerSpeed = maxSpeed * 0.52
          for (let i = 0; i < inner; i++) {
            const a = rand() * Math.PI * 2
            const v = innerSpeed * (0.8 + rand() * 0.3)
            addSpark(x, y, Math.cos(a) * v, Math.sin(a) * v, 1.1 + rand() * 0.7,
              1.6 + rand() * 1.2, altPal[1], 1.8, 55 * S, 0.045 + rand() * 0.02, 0, 0)
          }
        } else {
          const n = 142 + Math.floor(rand() * 56)
          for (let i = 0; i < n; i++) {
            const a = rand() * Math.PI * 2
            const v = maxSpeed * (0.22 + 0.78 * Math.sqrt(rand()))
            const color = rand() < 0.28 ? altPal[0] : pal[i % pal.length]
            addSpark(x, y, Math.cos(a) * v, Math.sin(a) * v, 1.15 + rand() * 0.95,
              1.6 + rand() * 1.5, color, 1.65 + rand() * 0.3, 58 * S, 0.045 + rand() * 0.03,
              rand() < 0.35 ? 16 + rand() * 20 : 0, rand() * 6.28)
          }
        }
        // A soft cloud of glitter at the burst centre.
        const bits = 22
        for (let i = 0; i < bits; i++) {
          const a = rand() * Math.PI * 2
          const v = (20 + rand() * 70) * S
          addSpark(x + (rand() - 0.5) * 8 * S, y + (rand() - 0.5) * 8 * S,
            Math.cos(a) * v, Math.sin(a) * v, 0.5 + rand() * 0.7,
            1.1 + rand() * 1.1, [1.0, 0.93, 0.72], 2.2, 24 * S, 0.03, 22 + rand() * 24, rand() * 6.28)
        }
        if (opts.onBurst) {
          try { opts.onBurst(type === 'willow' ? 1.1 : 1) } catch { /* audio failure must not stop visuals */ }
        }
      }

      function launchRocket(finale) {
        const S = scale
        const x = lerp(0.1 * width, 0.9 * width, Math.random())
        const apexY = lerp(0.14 * height, 0.5 * height, Math.random())
        const startY = height + 12 * S
        const gravity = 390 * S
        const distance = Math.max(80, startY - apexY)
        const vy0 = -Math.sqrt(2 * gravity * distance)
        const type = burstTypes[Math.floor(Math.random() * burstTypes.length)]
        particles.push({
          kind: 'rocket',
          x, y: startY, vx: (Math.random() - 0.5) * 46 * S, vy: vy0,
          life: 4, maxLife: 4, size: finale ? 2.8 : 2.4,
          r: 1.0, g: 0.82, b: 0.46,
          drag: 0, gravity, trail: 0.085,
          flicker: 0, phase: 0, age: 0, emitAcc: 0, burstType: type,
        })
        launched++
      }

      function emitExhaust(p) {
        const S = scale
        const count = 1 + (Math.random() < 0.55 ? 1 : 0)
        for (let i = 0; i < count; i++) {
          addSpark(
            p.x + (Math.random() - 0.5) * 3 * S, p.y + (Math.random() - 0.5) * 3 * S,
            p.vx * 0.2 + (Math.random() - 0.5) * 70 * S, p.vy * 0.08 + (Math.random() - 0.5) * 40 * S + 30 * S,
            0.24 + Math.random() * 0.38, 1.0 + Math.random() * 1.1,
            [1.0, 0.74 + Math.random() * 0.2, 0.34], 1.2, 36 * S, 0.06, 0, 0)
        }
      }

      function update(dt) {
        const arr = particles
        for (let i = arr.length - 1; i >= 0; i--) {
          const p = arr[i]
          if (p.kind === 'rocket') {
            p.age += dt
            p.x += p.vx * dt
            p.y += p.vy * dt
            p.vy += p.gravity * dt
            p.emitAcc += dt
            if (p.emitAcc >= 0.012) {
              p.emitAcc = 0
              emitExhaust(p)
            }
            if (p.vy >= 0 || p.age > 3.2 || p.y < -20) {
              explode(p.x, p.y, p.burstType)
              arr[i] = arr[arr.length - 1]
              arr.pop()
            }
            continue
          }
          p.life -= dt
          if (p.life <= 0) {
            arr[i] = arr[arr.length - 1]
            arr.pop()
            continue
          }
          p.x += p.vx * dt
          p.y += p.vy * dt
          p.vy += p.gravity * dt
          if (p.drag > 0) {
            const d = Math.exp(-p.drag * dt)
            p.vx *= d
            p.vy *= d
          }
        }
        if (arr.length > 9000) arr.splice(0, arr.length - 9000)
      }

      function buildVertices(elapsed) {
        let v = 0
        const arr = particles
        for (let i = 0; i < arr.length; i++) {
          const p = arr[i]
          let alpha
          if (p.kind === 'rocket') {
            alpha = 1
          } else {
            const t = clamp(p.life / p.maxLife, 0, 1)
            alpha = Math.pow(t, 0.55)
            if (p.flicker > 0) alpha *= 0.56 + 0.44 * Math.pow(Math.abs(Math.sin(p.flicker * elapsed + p.phase)), 0.7)
          }
          if (alpha <= 0.004) continue
          if (v + 6 > MAX_VERTS) break
          const speed = Math.hypot(p.vx, p.vy)
          let ux = 0
          let uy = 0
          if (speed > 0.0001) { ux = p.vx / speed; uy = p.vy / speed }
          const len = Math.min(78 * scale, speed * p.trail)
          const tx = p.x - ux * len
          const ty = p.y - uy * len
          const nx = -uy
          const ny = ux
          const half = p.size * 0.5
          const x1 = tx + nx * half, y1 = ty + ny * half
          const x2 = tx - nx * half, y2 = ty - ny * half
          const x3 = p.x - nx * half, y3 = p.y - ny * half
          const x4 = p.x + nx * half, y4 = p.y + ny * half
          const o = v * 6
          // triangle 1: tail-left, tail-right, head-right
          vertexData[o] = x1; vertexData[o + 1] = y1; vertexData[o + 2] = p.r; vertexData[o + 3] = p.g; vertexData[o + 4] = p.b; vertexData[o + 5] = 0
          vertexData[o + 6] = x2; vertexData[o + 7] = y2; vertexData[o + 8] = p.r; vertexData[o + 9] = p.g; vertexData[o + 10] = p.b; vertexData[o + 11] = 0
          vertexData[o + 12] = x3; vertexData[o + 13] = y3; vertexData[o + 14] = p.r; vertexData[o + 15] = p.g; vertexData[o + 16] = p.b; vertexData[o + 17] = alpha
          // triangle 2: tail-left, head-right, head-left
          vertexData[o + 18] = x1; vertexData[o + 19] = y1; vertexData[o + 20] = p.r; vertexData[o + 21] = p.g; vertexData[o + 22] = p.b; vertexData[o + 23] = 0
          vertexData[o + 24] = x3; vertexData[o + 25] = y3; vertexData[o + 26] = p.r; vertexData[o + 27] = p.g; vertexData[o + 28] = p.b; vertexData[o + 29] = alpha
          vertexData[o + 30] = x4; vertexData[o + 31] = y4; vertexData[o + 32] = p.r; vertexData[o + 33] = p.g; vertexData[o + 34] = p.b; vertexData[o + 35] = alpha
          v += 6
        }
        return v
      }

      function render(elapsed) {
        gl.viewport(0, 0, canvas.width, canvas.height)
        gl.clearColor(0, 0, 0, 0)
        gl.clear(gl.COLOR_BUFFER_BIT)
        gl.disable(gl.DEPTH_TEST)
        gl.enable(gl.BLEND)

        // Particle streaks (additive).
        const vcount = buildVertices(elapsed)
        if (vcount > 0) {
          gl.blendFunc(gl.ONE, gl.ONE)
          gl.useProgram(particleProg)
          gl.uniform2f(pRes, width, height)
          gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer)
          gl.bufferData(gl.ARRAY_BUFFER, vertexData.subarray(0, vcount * 6), gl.DYNAMIC_DRAW)
          const stride = 24
          gl.enableVertexAttribArray(pPos)
          gl.vertexAttribPointer(pPos, 2, gl.FLOAT, false, stride, 0)
          if (pCol >= 0) {
            gl.enableVertexAttribArray(pCol)
            gl.vertexAttribPointer(pCol, 4, gl.FLOAT, false, stride, 8)
          }
          gl.drawArrays(gl.TRIANGLES, 0, vcount)
          if (pCol >= 0) gl.disableVertexAttribArray(pCol)
          gl.disableVertexAttribArray(pPos)
        }

        // Giant title (textured quad, animated in WebGL).
        const total = SHOW1_MS / 1000
        const appear = smoothstep(0.12, 0.72, elapsed)
        const disappear = 1 - smoothstep(total - 1.5, total - 0.22, elapsed)
        const textAlpha = Math.min(appear, disappear)
        // Audio-reactive breathing: a drum hit pumps the title up and brightens it,
        // then it exhales back while waiting for the next hit.
        const drumTarget = textAlpha > 0.003 && typeof opts.getDrumLevel === 'function'
          ? clamp(Number(opts.getDrumLevel()) || 0, 0, 1)
          : 0
        const breathK = drumTarget > drumBreath ? 0.38 : 0.09
        drumBreath += (drumTarget - drumBreath) * breathK
        if (textAlpha > 0.003) {
          const jump = easeOutBack(clamp((elapsed - 0.12) / 0.72, 0, 1))
          const pulse = 1 + 0.085 * drumBreath
          const textScale = (0.6 + 0.4 * jump) * pulse
          const angle = Math.sin(elapsed * 1.35) * 0.011
          const drawW = Math.min(width * 0.9, height * 1.5)
          const drawH = drawW * 0.5
          gl.blendFunc(gl.ONE, gl.ONE)
          gl.useProgram(spriteProg)
          gl.activeTexture(gl.TEXTURE0)
          gl.bindTexture(gl.TEXTURE_2D, textTexture)
          gl.uniform1i(sTex, 0)
          gl.uniform2f(sRes, width, height)
          gl.uniform2f(sCenter, width / 2, height * 0.41)
          gl.uniform2f(sHalf, drawW / 2, drawH / 2)
          gl.uniform1f(sScale, textScale)
          gl.uniform1f(sAngle, angle)
          const glow = 1.06 + 0.4 * drumBreath
          gl.uniform3f(sTint, glow, glow * 0.98, glow * 0.96)
          gl.uniform1f(sAlpha, textAlpha)
          gl.uniform1f(sShimmer, 1 + 0.9 * drumBreath)
          gl.uniform1f(sTime, elapsed)
          gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer)
          gl.enableVertexAttribArray(sUnit)
          gl.vertexAttribPointer(sUnit, 2, gl.FLOAT, false, 0, 0)
          gl.drawArrays(gl.TRIANGLES, 0, 6)
          gl.disableVertexAttribArray(sUnit)
        }
      }

      function frame(now) {
        if (disposed) return
        if (!startedAt) { startedAt = now; last = now }
        const elapsed = (now - startedAt) / 1000
        const dt = Math.min(0.034, Math.max(0.001, (now - last) / 1000))
        last = now

        if (elapsed < launchEnd) {
          if (elapsed >= nextLaunch) {
            const finale = elapsed > launchEnd - 1.45
            const count = finale ? 2 + Math.floor(Math.random() * 2) : (Math.random() < 0.24 ? 2 : 1)
            for (let i = 0; i < count; i++) launchRocket(finale)
            nextLaunch = elapsed + (finale ? 0.17 : 0.3) + Math.random() * (finale ? 0.14 : 0.24)
          }
        }

        update(dt)
        render(elapsed)
        if (elapsed < SHOW1_MS / 1000 + 0.25) raf = requestAnimationFrame(frame)
      }
      raf = requestAnimationFrame(frame)

      return {
        dispose() {
          if (disposed) return
          disposed = true
          if (raf) cancelAnimationFrame(raf)
          window.removeEventListener('resize', resize)
          try {
            gl.deleteBuffer(vertexBuffer)
            gl.deleteBuffer(quadBuffer)
            gl.deleteTexture(textTexture)
            gl.deleteProgram(particleProg)
            gl.deleteProgram(spriteProg)
          } catch { /* context already gone */ }
        },
      }
    }

    /* ------------------------------------------------------------------ */
    /* WebGL: stage 2 - the stick figure 67 swap                           */
    /* ------------------------------------------------------------------ */

    const GLYPH_FONT = '"Arial Black", "Segoe UI Black", "Impact", "Microsoft YaHei", "PingFang SC", sans-serif'
    const GLYPH_SIZE = 300
    /** Held digits are smaller than the word glyphs so they look like something a stick figure can carry. */
    const HELD_SCALE = 0.64
    const GLYPH_FILES = ['2', '0', '6', '7']
    const WORD_SLOTS = [350, 650, 950, 1250]
    const WORD_Y = 140
    const TINT_TWO_A = [1.15, 0.88, 0.32]
    const TINT_ZERO = [1.16, 0.58, 0.36]
    const TINT_TWO_B = [1.08, 0.46, 0.8]
    const TINT_SIX = [0.72, 0.58, 1.12]
    const TINT_SEVEN = [0.44, 0.9, 1.08]
    const ARM_UPPER = 108
    const ARM_LOWER = 108
    // Centered directly above the palm, with the glyph's lower edge resting on the hand.
    const SIX_HAND_OFFSET = [0, -74]
    const SEVEN_HAND_OFFSET = [0, -74]
    // Hands hold the digits in front of the chest (left and right of the torso), not overhead.
    const SIX_HOME = [675, 690]
    const SEVEN_HOME = [925, 690]

    /** Stage-2 timeline, in seconds from the start of the stick-figure stage. */
    const T2 = {
      takeStart: 0.7,
      takeEnd: 1.7,
      // The 7 only appears once the 6 has reached the left hand, so from the first
      // frame the 7 is visible the two digits sit at the same height.
      appear7Start: 1.7,
      appear7End: 2.15,
      // At chest height, the 67 meme gesture: right side (7) goes up then down, then
      // left side (6) goes up then down, alternating. Both sides rise to exactly the
      // same peak height, so the 6 never rises higher than the 7. 4 seconds at 1.75 Hz = 7 cycles.
      bounceStart: 2.25,
      bounceEnd: 6.25,
      bounceHz: 1.75,
      bounceAmp: 48,
      throwFlickStart: 6.25,
      throwRelease: 6.6,
      throwFollow: 7.0,
      throwBack: 7.8,
      lift7Start: 7.8,
      lift7End: 8.8,
      aimEnd: 9.0,
      fly7Start: 9.0,
      fly7End: 10.1,
      handBackEnd: 10.8,
      fadeStart: 11.5,
      fadeEnd: 12.57,
    }

    const LEFT_TRACK = [
      [0, 712, 742],
      [0.65, 712, 742],
      [1.2, SIX_HOME[0], SIX_HOME[1], easeInOutCubic],
      [T2.throwFlickStart, SIX_HOME[0], SIX_HOME[1]],
      [T2.throwRelease, 600, 690, easeInCubic],
      [T2.throwFollow, 630, 720, easeOutCubic],
      [T2.throwBack, 712, 742, easeInOutCubic],
      [STAGE2_MS / 1000, 712, 742],
    ]

    const RIGHT_TRACK = [
      [0, 888, 742],
      [0.95, 888, 742],
      [1.45, SEVEN_HOME[0], SEVEN_HOME[1], easeInOutCubic],
      [T2.lift7Start, SEVEN_HOME[0], SEVEN_HOME[1]],
      [T2.lift7End, 905, 432, easeInOutCubic],
      [T2.aimEnd, 915, 420, easeOutCubic],
      [T2.fly7End, 915, 420],
      [T2.handBackEnd, 888, 742, easeInOutCubic],
      [STAGE2_MS / 1000, 888, 742],
    ]

    function sampleTrack(t, keys) {
      if (t <= keys[0][0]) return [keys[0][1], keys[0][2]]
      for (let i = 1; i < keys.length; i++) {
        if (t <= keys[i][0]) {
          const from = keys[i - 1]
          const to = keys[i]
          const k = clamp((t - from[0]) / Math.max(1e-6, to[0] - from[0]), 0, 1)
          const ease = to[3] || easeInOutCubic
          const e = ease(k)
          return [from[1] + (to[1] - from[1]) * e, from[2] + (to[2] - from[2]) * e]
        }
      }
      const lastKey = keys[keys.length - 1]
      return [lastKey[1], lastKey[2]]
    }

    /**
     * Two-bone IK. Returns the elbow and the reachable hand point; elbows stay on
     * the outside of the body (left elbow left of the spine, right elbow right).
     */
    function solveArm(shoulder, target, upper, lower, leftSide) {
      const dx = target[0] - shoulder[0]
      const dy = target[1] - shoulder[1]
      const raw = Math.hypot(dx, dy) || 0.0001
      const d = Math.min(raw, upper + lower - 0.02)
      const ux = dx / raw
      const uy = dy / raw
      const hx = shoulder[0] + ux * d
      const hy = shoulder[1] + uy * d
      const along = (upper * upper - lower * lower + d * d) / (2 * d)
      const height = Math.sqrt(Math.max(0, upper * upper - along * along))
      let ex = shoulder[0] + ux * along + (-uy) * height
      let ey = shoulder[1] + uy * along + ux * height
      if ((leftSide && ex > shoulder[0]) || (!leftSide && ex < shoulder[0])) {
        ex = shoulder[0] + ux * along + uy * height
        ey = shoulder[1] + uy * along - ux * height
      }
      return { elbow: [ex, ey], hand: [hx, hy] }
    }

    function createGlyphTexture(gl, ch) {
      const size = 256
      const canvas = document.createElement('canvas')
      canvas.width = size
      canvas.height = size
      const c = canvas.getContext('2d')
      if (!c) return null
      c.clearRect(0, 0, size, size)
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      c.font = '900 212px ' + GLYPH_FONT
      c.fillStyle = '#ffffff'
      c.shadowColor = 'rgba(255,255,255,0.95)'
      c.shadowBlur = 24
      c.fillText(ch, size / 2, size / 2 + 8)
      c.fillText(ch, size / 2, size / 2 + 8)
      c.shadowBlur = 0
      c.shadowColor = 'transparent'
      c.fillText(ch, size / 2, size / 2 + 8)
      return uploadCanvasTexture(gl, canvas, true)
    }

    function startStickman(canvas, options) {
      const opts = options || {}
      let gl = null
      try { gl = createGlContext(canvas) } catch { gl = null }
      if (!gl) return null

      let solidProg = null
      let spriteProg = null
      const glyphTex = {}
      try {
        solidProg = createProgram(gl, PARTICLE_VS, PARTICLE_FS)
        spriteProg = createProgram(gl, SPRITE_VS, SPRITE_FS)
        for (const ch of GLYPH_FILES) glyphTex[ch] = createGlyphTexture(gl, ch)
        for (const ch of GLYPH_FILES) if (!glyphTex[ch]) throw new Error('glyph texture ' + ch)
      } catch (error) {
        try { console.warn('[new-year-easter-egg] WebGL stage 2 unavailable:', error) } catch { /* ignore */ }
        return null
      }

      const pPos = gl.getAttribLocation(solidProg, 'a_pos')
      const pCol = gl.getAttribLocation(solidProg, 'a_color')
      const pRes = gl.getUniformLocation(solidProg, 'u_res')
      const sUnit = gl.getAttribLocation(spriteProg, 'a_unit')
      const sRes = gl.getUniformLocation(spriteProg, 'u_res')
      const sCenter = gl.getUniformLocation(spriteProg, 'u_center')
      const sHalf = gl.getUniformLocation(spriteProg, 'u_half')
      const sScale = gl.getUniformLocation(spriteProg, 'u_scale')
      const sAngle = gl.getUniformLocation(spriteProg, 'u_angle')
      const sTex = gl.getUniformLocation(spriteProg, 'u_tex')
      const sTint = gl.getUniformLocation(spriteProg, 'u_tint')
      const sAlpha = gl.getUniformLocation(spriteProg, 'u_alpha')
      const sShimmer = gl.getUniformLocation(spriteProg, 'u_shimmer')
      const sTime = gl.getUniformLocation(spriteProg, 'u_time')

      const vertexBuffer = gl.createBuffer()
      const quadBuffer = gl.createBuffer()
      gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer)
      gl.bufferData(gl.ARRAY_BUFFER, SPRITE_QUAD, gl.STATIC_DRAW)

      const MAX_SOLID_VERTS = 24000
      const vertexData = new Float32Array(MAX_SOLID_VERTS * 6)
      const solidVerts = []

      let width = 1
      let height = 1
      let scale = 1
      let originX = 0
      let originY = 0
      let disposed = false
      let raf = 0
      let startedAt = 0

      function resize() {
        const dpr = Math.min(window.devicePixelRatio || 1, 2)
        width = Math.max(1, window.innerWidth)
        height = Math.max(1, window.innerHeight)
        canvas.width = Math.max(1, Math.round(width * dpr))
        canvas.height = Math.max(1, Math.round(height * dpr))
        scale = Math.min(width / 1600, height / 900)
        originX = (width - 1600 * scale) / 2
        originY = (height - 900 * scale) / 2
      }
      resize()
      window.addEventListener('resize', resize)

      /* ---------- stick figure pose ---------- */

      function computePose(t) {
        const offIn = 1 - easeOutCubic(clamp((t - 0.12) / 0.82, 0, 1))
        const offY = offIn * 96
        const baseL = sampleTrack(t, LEFT_TRACK)
        const baseR = sampleTrack(t, RIGHT_TRACK)
        // Horizontal sway only; vertical motion is decided below.
        const handL = [baseL[0] + Math.sin(t * 2.1) * 1.5, baseL[1] + offY]
        const handR = [baseR[0] + Math.sin(t * 2.1 + 1.3) * 1.5, baseR[1] + offY]
        if (t > T2.bounceStart && t < T2.bounceEnd) {
          const u = t - T2.bounceStart
          const phase = u * Math.PI * 2 * T2.bounceHz
          const wave = Math.sin(phase)
          // Right hand (holding 7) lifts first, then comes back down; only then
          // the left hand (holding 6) lifts and returns. Each side uses the same
          // half-sine and the same amplitude, so both reach exactly the same peak.
          // The 6 therefore never rises above the peak already reached by the 7.
          const upR = Math.max(0, wave)
          const upL = Math.max(0, -wave)
          handR[1] -= upR * T2.bounceAmp
          handL[1] -= upL * T2.bounceAmp
        }
        const shoulder = [800, 620 + offY]
        return {
          offY,
          stickAlpha: smoothstep(0.08, 0.55, t),
          shoulder,
          hip: [800, 704 + offY],
          neck: [800, 608 + offY],
          head: [800, 556 + offY],
          armL: solveArm(shoulder, handL, ARM_UPPER, ARM_LOWER, true),
          armR: solveArm(shoulder, handR, ARM_UPPER, ARM_LOWER, false),
        }
      }

      const releaseHand = computePose(T2.throwRelease).armL.hand
      const SIX_RELEASE = [releaseHand[0] + SIX_HAND_OFFSET[0], releaseHand[1] + SIX_HAND_OFFSET[1]]
      const flyStartHand = computePose(T2.fly7Start).armR.hand
      const SEVEN_FLY_START = [flyStartHand[0] + SEVEN_HAND_OFFSET[0], flyStartHand[1] + SEVEN_HAND_OFFSET[1]]
      const SIX_TAKE_TARGET = [SIX_HOME[0] + SIX_HAND_OFFSET[0], SIX_HOME[1] + SIX_HAND_OFFSET[1]]

      /* ---------- solid geometry builders (design-space coordinates) ---------- */

      function pushSolid(x, y, color, alpha) {
        if (solidVerts.length >= MAX_SOLID_VERTS * 6) return
        solidVerts.push(x, y, color[0], color[1], color[2], alpha)
      }
      function solidTri(ax, ay, bx, by, cx, cy, color, alpha) {
        pushSolid(ax, ay, color, alpha)
        pushSolid(bx, by, color, alpha)
        pushSolid(cx, cy, color, alpha)
      }
      function solidQuad(x1, y1, x2, y2, lineWidth, color, alpha) {
        const dx = x2 - x1
        const dy = y2 - y1
        const len = Math.hypot(dx, dy)
        if (len < 0.0001) return
        const nx = -dy / len * lineWidth * 0.5
        const ny = dx / len * lineWidth * 0.5
        const ax = x1 + nx, ay = y1 + ny
        const bx = x1 - nx, by = y1 - ny
        const cx = x2 - nx, cy = y2 - ny
        const dx2 = x2 + nx, dy2 = y2 + ny
        solidTri(ax, ay, bx, by, cx, cy, color, alpha)
        solidTri(ax, ay, cx, cy, dx2, dy2, color, alpha)
      }
      function solidDisc(cx, cy, r, color, alpha, segments) {
        const n = segments || 18
        for (let i = 0; i < n; i++) {
          const a0 = (Math.PI * 2 * i) / n
          const a1 = (Math.PI * 2 * (i + 1)) / n
          solidTri(cx, cy, cx + Math.cos(a0) * r, cy + Math.sin(a0) * r, cx + Math.cos(a1) * r, cy + Math.sin(a1) * r, color, alpha)
        }
      }
      function solidRing(cx, cy, r, thickness, color, alpha, segments) {
        const n = segments || 36
        let px = cx + r
        let py = cy
        for (let i = 1; i <= n; i++) {
          const a = (Math.PI * 2 * i) / n
          const nx = cx + Math.cos(a) * r
          const ny = cy + Math.sin(a) * r
          solidQuad(px, py, nx, ny, thickness, color, alpha)
          px = nx
          py = ny
        }
      }

      const STICK_COLOR = [0.84, 0.92, 1.0]

      function drawStickman(pose, alpha) {
        const a = pose.stickAlpha * alpha * 0.97
        if (a <= 0.003) return
        const lineW = 11
        const off = pose.offY
        // torso
        solidQuad(pose.hip[0], pose.hip[1], pose.neck[0], pose.neck[1], 12, STICK_COLOR, a)
        // legs with a little knee bend
        solidQuad(pose.hip[0], pose.hip[1], 771, 770 + off, lineW, STICK_COLOR, a)
        solidQuad(771, 770 + off, 748, 836 + off, lineW, STICK_COLOR, a)
        solidQuad(748, 836 + off, 714, 836 + off, 9, STICK_COLOR, a)
        solidQuad(pose.hip[0], pose.hip[1], 829, 770 + off, lineW, STICK_COLOR, a)
        solidQuad(829, 770 + off, 852, 836 + off, lineW, STICK_COLOR, a)
        solidQuad(852, 836 + off, 886, 836 + off, 9, STICK_COLOR, a)
        solidDisc(pose.hip[0], pose.hip[1], lineW * 0.55, STICK_COLOR, a, 14)
        solidDisc(771, 770 + off, lineW * 0.5, STICK_COLOR, a, 12)
        solidDisc(829, 770 + off, lineW * 0.5, STICK_COLOR, a, 12)
        // arms
        for (const arm of [pose.armL, pose.armR]) {
          solidQuad(pose.shoulder[0], pose.shoulder[1], arm.elbow[0], arm.elbow[1], lineW, STICK_COLOR, a)
          solidQuad(arm.elbow[0], arm.elbow[1], arm.hand[0], arm.hand[1], lineW, STICK_COLOR, a)
          solidDisc(arm.elbow[0], arm.elbow[1], lineW * 0.5, STICK_COLOR, a, 12)
          solidDisc(arm.hand[0], arm.hand[1], lineW * 0.62, STICK_COLOR, a, 14)
        }
        solidDisc(pose.shoulder[0], pose.shoulder[1], lineW * 0.55, STICK_COLOR, a, 14)
        // head: faint fill so fireworks behind do not show through the face, then a bold ring
        solidDisc(pose.head[0], pose.head[1], 44, STICK_COLOR, a * 0.1, 28)
        solidRing(pose.head[0], pose.head[1], 44, 10, STICK_COLOR, a, 40)
      }

      /* ---------- frame ---------- */

      function drawGlyph(ch, x, y, size, rotation, tint, alpha, boost, shimmer, elapsed) {
        if (alpha <= 0.003) return
        gl.uniform2f(sCenter, originX + x * scale, originY + y * scale)
        gl.uniform2f(sHalf, size * scale * 0.5, size * scale * 0.5)
        gl.uniform1f(sScale, 1)
        gl.uniform1f(sAngle, rotation)
        gl.uniform3f(sTint, tint[0] * boost, tint[1] * boost, tint[2] * boost)
        gl.uniform1f(sAlpha, alpha)
        gl.uniform1f(sShimmer, shimmer)
        gl.uniform1f(sTime, elapsed)
        gl.bindTexture(gl.TEXTURE_2D, glyphTex[ch])
        gl.drawArrays(gl.TRIANGLES, 0, 6)
      }

      function render(t) {
        gl.viewport(0, 0, canvas.width, canvas.height)
        gl.clearColor(0, 0, 0, 0)
        gl.clear(gl.COLOR_BUFFER_BIT)
        gl.disable(gl.DEPTH_TEST)
        gl.enable(gl.BLEND)

        const fadeIn = smoothstep(0.0, 0.28, t)
        const fadeOut = 1 - smoothstep(T2.fadeStart, T2.fadeEnd, t)
        const sceneAlpha = Math.min(fadeIn, fadeOut)
        if (sceneAlpha <= 0.003) return

        const pose = computePose(t)

        // Stick figure as solid premultiplied geometry.
        solidVerts.length = 0
        drawStickman(pose, sceneAlpha)
        const solidVertCount = Math.floor(solidVerts.length / 6)
        if (solidVertCount > 0) {
          const count = Math.min(solidVertCount, MAX_SOLID_VERTS)
          for (let i = 0; i < count; i++) {
            const si = i * 6
            const di = i * 6
            vertexData[di] = originX + solidVerts[si] * scale
            vertexData[di + 1] = originY + solidVerts[si + 1] * scale
            vertexData[di + 2] = solidVerts[si + 2]
            vertexData[di + 3] = solidVerts[si + 3]
            vertexData[di + 4] = solidVerts[si + 4]
            vertexData[di + 5] = solidVerts[si + 5]
          }
          gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
          gl.useProgram(solidProg)
          gl.uniform2f(pRes, width, height)
          gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer)
          gl.bufferData(gl.ARRAY_BUFFER, vertexData.subarray(0, count * 6), gl.DYNAMIC_DRAW)
          const stride = 24
          gl.enableVertexAttribArray(pPos)
          gl.vertexAttribPointer(pPos, 2, gl.FLOAT, false, stride, 0)
          if (pCol >= 0) {
            gl.enableVertexAttribArray(pCol)
            gl.vertexAttribPointer(pCol, 4, gl.FLOAT, false, stride, 8)
          }
          gl.drawArrays(gl.TRIANGLES, 0, count)
          if (pCol >= 0) gl.disableVertexAttribArray(pCol)
          gl.disableVertexAttribArray(pPos)
        }

        // Glyphs as additive textured quads.
        gl.blendFunc(gl.ONE, gl.ONE)
        gl.useProgram(spriteProg)
        gl.activeTexture(gl.TEXTURE0)
        gl.uniform1i(sTex, 0)
        gl.uniform2f(sRes, width, height)
        gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer)
        gl.enableVertexAttribArray(sUnit)
        gl.vertexAttribPointer(sUnit, 2, gl.FLOAT, false, 0, 0)

        const landed = t >= T2.fly7End ? t - T2.fly7End : 0
        const wordBoost = t >= T2.fly7End ? 1 + 0.42 * Math.exp(-landed * 4.6) : 1
        const wordPulse = t >= T2.fly7End ? 0.045 * Math.exp(-landed * 6.5) * Math.sin(landed * 16) : 0
        const introScale = (delay) => 0.55 + 0.45 * easeOutBack(clamp((t - delay) / 0.55, 0, 1))
        const introAlpha = (delay) => smoothstep(delay, delay + 0.22, t)

        // 2 0 2 stay in place.
        const fixed = [
          { ch: '2', tint: TINT_TWO_A, delay: 0.02 },
          { ch: '0', tint: TINT_ZERO, delay: 0.09 },
          { ch: '2', tint: TINT_TWO_B, delay: 0.16 },
        ]
        for (let i = 0; i < fixed.length; i++) {
          const d = fixed[i]
          drawGlyph(d.ch, WORD_SLOTS[i], WORD_Y, GLYPH_SIZE * (introScale(d.delay) + wordPulse), 0,
            d.tint, sceneAlpha * introAlpha(d.delay), wordBoost, 0.35, t)
        }

        // The 6: starts in the word, flies to the left hand, bobs in sync with the 7 at
        // the same height, then is flung away to the left and downward (never above the 7).
        if (t < T2.takeStart) {
          drawGlyph('6', WORD_SLOTS[3], WORD_Y, GLYPH_SIZE * introScale(0.23), 0,
            TINT_SIX, sceneAlpha * introAlpha(0.23), 1, 0.35, t)
        } else if (t < T2.throwRelease) {
          if (t < T2.takeEnd) {
            const k = easeInOutCubic((t - T2.takeStart) / (T2.takeEnd - T2.takeStart))
            const p = quadraticBezier([WORD_SLOTS[3], WORD_Y], [1010, 10], SIX_TAKE_TARGET, k)
            const rot = lerp(0, -0.24, k)
            const size = GLYPH_SIZE * lerp(1, HELD_SCALE, k)
            drawGlyph('6', p[0], p[1], size, rot, TINT_SIX, sceneAlpha, 1 + 0.25 * Math.sin(k * Math.PI), 0.45, t)
          } else {
            const settle = smoothstep(T2.takeEnd, T2.takeEnd + 0.25, t)
            const x = pose.armL.hand[0] + SIX_HAND_OFFSET[0]
            const y = pose.armL.hand[1] + SIX_HAND_OFFSET[1]
            const rot = lerp(-0.24, 0, settle) + Math.sin(t * 2.6) * 0.025
            drawGlyph('6', x, y, GLYPH_SIZE * HELD_SCALE, rot, TINT_SIX, sceneAlpha, 1, 0.45, t)
          }
        } else {
          const u = t - T2.throwRelease
          const x = SIX_RELEASE[0] - 760 * u
          // Starts exactly level with the 7 and only falls from there, so the 6 is never higher.
          const y = SIX_RELEASE[1] + 20 * u + 0.5 * 560 * u * u
          const alpha = 1 - smoothstep(0.4, 1.05, u)
          if (alpha > 0.003) {
            const shrink = 1 - 0.42 * clamp(u / 1.0, 0, 1)
            drawGlyph('6', x, y, GLYPH_SIZE * HELD_SCALE * shrink, -5.5 * u, TINT_SIX, alpha * sceneAlpha, 1, 0.45, t)
          }
        }

        // The 7: pops into the right hand, bobs at exactly the same height as the 6,
        // then flies into the word once the 6 is gone.
        if (t >= T2.appear7Start) {
          if (t < T2.fly7Start) {
            const k = clamp((t - T2.appear7Start) / (T2.appear7End - T2.appear7Start), 0, 1)
            const pop = 0.18 + 0.82 * easeOutBack(k)
            const x = pose.armR.hand[0] + SEVEN_HAND_OFFSET[0]
            const y = pose.armR.hand[1] + SEVEN_HAND_OFFSET[1]
            const rot = Math.sin(t * 2.4 + 1) * 0.03
            const alpha = smoothstep(T2.appear7Start, T2.appear7Start + 0.16, t)
            drawGlyph('7', x, y, GLYPH_SIZE * HELD_SCALE * pop, rot, TINT_SEVEN, alpha * sceneAlpha, 1 + 0.3 * (1 - k), 0.45, t)
          } else if (t < T2.fly7End) {
            const k = easeInOutCubic((t - T2.fly7Start) / (T2.fly7End - T2.fly7Start))
            const p = quadraticBezier(SEVEN_FLY_START, [1130, 160], [WORD_SLOTS[3], WORD_Y], k)
            const rot = Math.sin(k * Math.PI) * 0.15
            const size = GLYPH_SIZE * lerp(HELD_SCALE, 1.0, k)
            drawGlyph('7', p[0], p[1], size, rot, TINT_SEVEN, sceneAlpha, 1 + 0.4 * Math.sin(k * Math.PI), 0.5, t)
          } else {
            const size = GLYPH_SIZE * (1 + 0.17 * Math.exp(-landed * 6.5) * Math.sin(landed * 17))
            drawGlyph('7', WORD_SLOTS[3], WORD_Y, size, 0, TINT_SEVEN, sceneAlpha, 1 + 0.9 * Math.exp(-landed * 4.2), 0.35, t)
          }
        }

        gl.disableVertexAttribArray(sUnit)
      }

      function frame(now) {
        if (disposed) return
        if (!startedAt) startedAt = now
        const elapsed = (now - startedAt) / 1000
        render(elapsed)
        if (elapsed < STAGE2_MS / 1000 + 0.1) raf = requestAnimationFrame(frame)
      }
      raf = requestAnimationFrame(frame)

      return {
        dispose() {
          if (disposed) return
          disposed = true
          if (raf) cancelAnimationFrame(raf)
          window.removeEventListener('resize', resize)
          try {
            gl.deleteBuffer(vertexBuffer)
            gl.deleteBuffer(quadBuffer)
            for (const ch of GLYPH_FILES) gl.deleteTexture(glyphTex[ch])
            gl.deleteProgram(solidProg)
            gl.deleteProgram(spriteProg)
          } catch { /* context already gone */ }
        },
      }
    }

    /* ------------------------------------------------------------------ */
    /* Sound: hidden direct-link soundtrack + synthesized firework accents */
    /* ------------------------------------------------------------------ */

    /**
     * The soundtrack is a plain HTMLAudioElement that is never attached to the
     * DOM, so no video, player, or webpage interface is shown. The Host streams
     * the user's direct M4A link (falling back to Bilibili's audio if the signed
     * link has expired) through ROUTE_PREFIX + '/audio'. During the countdown the
     * element is only primed muted (so the browser's autoplay permission is
     * obtained without making a sound); startAudible() resets it to the beginning
     * and unmutes it when the countdown has ended. If the browser still blocks
     * playback, the overlay surfaces "Enable sound".
     */
    function createBgmAudio(hooks) {
      const audio = new Audio()
      audio.preload = 'auto'
      audio.src = ROUTE_PREFIX + '/audio'
      audio.loop = false
      audio.volume = 0.92
      let stopped = false
      let released = false
      let fadeTimer = null
      let revealed = false
      // Real-time drum analysis: the AudioContext taps the same element through an
      // AnalyserNode and routes it on to the speakers. The WebGL title reads the
      // returned low-frequency beat envelope to drive its breathing animation.
      let audioCtx = null
      let analyser = null
      let freqData = null
      let drumLevel = 0
      let lastBeatAt = 0
      let lastDrumCall = 0
      let prevDrumEnergy = 0
      let drumFloor = 0

      const onPlaying = () => { if (!stopped && !released && hooks.onPlaying) hooks.onPlaying() }
      const onError = () => { if (!stopped && !released && hooks.onError) hooks.onError() }
      const onEnded = () => { if (!stopped && !released && hooks.onEnded) hooks.onEnded() }
      audio.addEventListener('playing', onPlaying)
      audio.addEventListener('error', onError)
      audio.addEventListener('ended', onEnded)

      function release() {
        if (released) return
        released = true
        if (fadeTimer !== null) { window.clearTimeout(fadeTimer); fadeTimer = null }
        const ctx = audioCtx
        audioCtx = null
        analyser = null
        freqData = null
        drumLevel = 0
        try { if (ctx && ctx.state !== 'closed') ctx.close() } catch { /* ignore */ }
        audio.removeEventListener('playing', onPlaying)
        audio.removeEventListener('error', onError)
        audio.removeEventListener('ended', onEnded)
        try { audio.pause() } catch { /* ignore */ }
        try {
          audio.removeAttribute('src')
          audio.load()
        } catch { /* ignore */ }
      }

      function tryPlay() {
        if (stopped || released) return
        try {
          const p = audio.play()
          if (p && typeof p.catch === 'function') {
            p.catch((error) => {
              if (stopped || released) return
              if (error && error.name === 'NotAllowedError') {
                if (hooks.onBlocked) hooks.onBlocked()
              } else if (error && error.name === 'AbortError') {
                // A rapid stop/replace aborts play(); nothing to report.
              } else if (hooks.onError) {
                hooks.onError(error)
              }
            })
          }
        } catch (error) {
          if (hooks.onError) hooks.onError(error)
        }
      }

      /** Build the media-element tap once. If Web Audio is unavailable the element keeps its native output. */
      function ensureAnalyser() {
        if (analyser || released) return
        const AudioCtor = window.AudioContext || window.webkitAudioContext
        if (!AudioCtor) return
        try {
          const ctx = new AudioCtor()
          const source = ctx.createMediaElementSource(audio)
          const an = ctx.createAnalyser()
          an.fftSize = 1024
          an.smoothingTimeConstant = 0.3
          an.minDecibels = -90
          an.maxDecibels = -10
          const data = new Uint8Array(an.frequencyBinCount)
          source.connect(an)
          an.connect(ctx.destination)
          audioCtx = ctx
          analyser = an
          freqData = data
        } catch {
          // Restore native element output if the graph could not be completed.
          try { if (audioCtx && audioCtx.state !== 'closed') audioCtx.close() } catch { /* ignore */ }
          audioCtx = null
          analyser = null
          freqData = null
        }
      }

      /** Try to unlock the Web Audio graph; surfaces the Enable sound control if it stays suspended. */
      function resumeContext() {
        const ctx = audioCtx
        if (!ctx) return
        try {
          const p = ctx.resume()
          if (p && typeof p.then === 'function') p.then(() => {
            if (!stopped && !released && ctx.state === 'running' && hooks.onPlaying) hooks.onPlaying()
          }, () => {})
        } catch { /* ignore */ }
        window.setTimeout(() => {
          if (stopped || released || audioCtx !== ctx) return
          if (ctx.state !== 'running' && hooks.onBlocked) hooks.onBlocked()
        }, 450)
      }

      return {
        /** Buffer and start playback silently; no music is audible yet. */
        primeSilently() {
          if (stopped || released) return
          revealed = false
          ensureAnalyser()
          resumeContext()
          try { audio.muted = true } catch { /* ignore */ }
          tryPlay()
        },
        /** Called once when the countdown ends: start the soundtrack from 0:00, audibly. */
        startAudible() {
          if (stopped || released || revealed) return
          revealed = true
          try { audio.currentTime = 0 } catch { /* metadata may not be ready yet; it is already at the start */ }
          try { audio.muted = false } catch { /* ignore */ }
          ensureAnalyser()
          resumeContext()
          tryPlay()
        },
        retry() {
          if (released) return
          try { audio.muted = !revealed } catch { /* ignore */ }
          try { if (audio.error) audio.load() } catch { /* ignore */ }
          ensureAnalyser()
          resumeContext()
          tryPlay()
        },
        /**
         * Low-frequency drum envelope in [0, 1]: instant attack on a kick/snare
         * onset, exponential-ish decay until the next hit. Called from the
         * fireworks render loop so the title can breathe with the beat.
         */
        getDrumLevel() {
          if (!analyser || !freqData || stopped || released) return 0
          analyser.getByteFrequencyData(freqData)
          // fftSize 1024 at 44.1/48 kHz is about 43-47 Hz per bin: bins 1-6 are the
          // kick/bass drum range, bins 7-18 add the snare body.
          let low = 0
          for (let i = 1; i <= 6; i++) low += freqData[i]
          low /= 6 * 255
          let mid = 0
          for (let i = 7; i <= 18; i++) mid += freqData[i]
          mid /= 12 * 255
          const energy = low * 0.82 + mid * 0.18
          const now = performance.now()
          if (lastDrumCall === 0) {
            lastDrumCall = now
            drumFloor = Math.max(0.025, energy)
            prevDrumEnergy = energy
            return 0
          }
          const dt = Math.min(0.06, Math.max(0.001, (now - lastDrumCall) / 1000))
          lastDrumCall = now
          drumFloor = Math.max(0.025, drumFloor * 0.985 + energy * 0.015)
          drumLevel = Math.max(0, drumLevel - dt * 2.7)
          const rising = energy - prevDrumEnergy
          if (now - lastBeatAt > 140 && energy > drumFloor * 1.28 + 0.02 && rising > 0.01) {
            lastBeatAt = now
            const strength = clamp(0.5 + (energy - drumFloor) * 3.2, 0.5, 1)
            drumLevel = Math.max(drumLevel, strength)
          }
          prevDrumEnergy = energy
          return drumLevel
        },
        stop(fadeMs) {
          if (stopped || released) return
          stopped = true
          const fade = fadeMs === undefined ? 420 : fadeMs
          if (fade <= 0) { release(); return }
          const startVolume = audio.volume
          const started = performance.now()
          const tick = () => {
            if (released) return
            const k = clamp((performance.now() - started) / fade, 0, 1)
            try { audio.volume = Math.max(0, startVolume * (1 - k)) } catch { /* ignore */ }
            if (k >= 1) release()
            else fadeTimer = window.setTimeout(tick, 40)
          }
          fadeTimer = window.setTimeout(tick, 40)
        },
      }
    }

    /** Short synthesized thumps and crackles layered over the soundtrack. */
    function createFireworkSynth() {
      const AudioCtor = window.AudioContext || window.webkitAudioContext
      let ctx = null
      let master = null
      let noise = null
      let released = false
      let lastBoom = 0

      function ensure() {
        if (ctx) return ctx
        if (!AudioCtor) return null
        try {
          ctx = new AudioCtor()
          master = ctx.createGain()
          master.gain.value = 0.32
          master.connect(ctx.destination)
          const length = Math.floor(ctx.sampleRate * 1.0)
          noise = ctx.createBuffer(1, length, ctx.sampleRate)
          const data = noise.getChannelData(0)
          for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1
        } catch {
          ctx = null
          master = null
          noise = null
          return null
        }
        return ctx
      }

      function resume() {
        const c = ensure()
        if (!c) return Promise.resolve(false)
        let p = null
        try { p = c.resume() } catch { return Promise.resolve(false) }
        return Promise.resolve(p).then(() => c.state === 'running', () => false)
      }

      function boom(strength) {
        if (released) return
        const c = ensure()
        if (!c || c.state !== 'running' || !noise) return
        const now = c.currentTime
        if (now - lastBoom < 0.06) return
        lastBoom = now
        const s = clamp(strength || 1, 0.3, 1.6)
        const t = now + 0.006
        try {
          // Low boom with a falling pitch.
          const osc = c.createOscillator()
          const og = c.createGain()
          osc.type = 'sine'
          osc.frequency.setValueAtTime(150, t)
          osc.frequency.exponentialRampToValueAtTime(42, t + 0.42)
          og.gain.setValueAtTime(0.0001, t)
          og.gain.exponentialRampToValueAtTime(0.5 * s, t + 0.008)
          og.gain.exponentialRampToValueAtTime(0.0001, t + 0.62)
          osc.connect(og)
          og.connect(master)
          osc.start(t)
          osc.stop(t + 0.68)

          // Low-passed rumble.
          const n1 = c.createBufferSource()
          n1.buffer = noise
          n1.loop = true
          const lp = c.createBiquadFilter()
          lp.type = 'lowpass'
          lp.frequency.setValueAtTime(1100, t)
          lp.frequency.exponentialRampToValueAtTime(180, t + 0.55)
          const ng1 = c.createGain()
          ng1.gain.setValueAtTime(0.0001, t)
          ng1.gain.exponentialRampToValueAtTime(0.34 * s, t + 0.015)
          ng1.gain.exponentialRampToValueAtTime(0.0001, t + 0.75)
          n1.connect(lp)
          lp.connect(ng1)
          ng1.connect(master)
          n1.start(t)
          n1.stop(t + 0.8)

          // High crackle tail.
          const n2 = c.createBufferSource()
          n2.buffer = noise
          n2.loop = true
          const hp = c.createBiquadFilter()
          hp.type = 'highpass'
          hp.frequency.setValueAtTime(2200, t + 0.04)
          const ng2 = c.createGain()
          ng2.gain.setValueAtTime(0.0001, t + 0.05)
          ng2.gain.linearRampToValueAtTime(0.1 * s, t + 0.08)
          ng2.gain.exponentialRampToValueAtTime(0.0001, t + 0.52)
          n2.connect(hp)
          hp.connect(ng2)
          ng2.connect(master)
          n2.start(t + 0.04)
          n2.stop(t + 0.58)
        } catch { /* audio must never break the visuals */ }
      }

      return {
        resume,
        boom,
        dispose() {
          if (released) return
          released = true
          try { if (ctx) ctx.close() } catch { /* ignore */ }
          ctx = null
          master = null
          noise = null
        },
      }
    }

    /* ------------------------------------------------------------------ */
    /* Styles                                                              */
    /* ------------------------------------------------------------------ */

    const SETTINGS_CSS = `
.nye-settings { display:flex; flex-direction:column; gap:24px; width:100%; min-width:0; padding:8px 0 24px; box-sizing:border-box; color:var(--dsw-alias-label-primary); font-family:inherit; }
.nye-title { margin:0 0 -2px; font-size:18px; line-height:28px; font-weight:500; color:var(--dsw-alias-label-primary); }
.nye-card { min-width:0; border:0.5px solid var(--dsw-alias-border-l1); border-radius:var(--dsw-radius-xl, 16px); background:var(--dsw-alias-bg-layer-1); box-sizing:border-box; }
.nye-hero { position:relative; overflow:hidden; padding:22px 20px 20px; border-color:transparent; background:radial-gradient(120% 140% at 15% 0%, #2a2380 0%, #121548 42%, #070a24 100%); }
.nye-hero::after { content:''; position:absolute; inset:-42% -18% auto auto; width:230px; height:230px; background:radial-gradient(circle, rgba(255,120,180,0.38), transparent 65%); pointer-events:none; }
.nye-hero-art { position:relative; z-index:1; display:flex; flex-direction:column; gap:2px; }
.nye-hero-big { font-weight:900; font-size:30px; line-height:1.18; letter-spacing:-0.01em; white-space:nowrap; font-family:"Arial Black","Segoe UI Black","Microsoft YaHei",sans-serif; background:linear-gradient(90deg,#ffe66b 0%,#ffb347 22%,#ff7ab8 46%,#c78bff 66%,#66d9ff 84%,#9dffcf 100%); -webkit-background-clip:text; background-clip:text; color:transparent; }
.nye-hero-sub { font-size:12px; line-height:20px; letter-spacing:0.04em; color:rgba(224,232,255,0.8); }
.nye-hero-desc { position:relative; z-index:1; margin:14px 0 0; font-size:13px; line-height:22px; color:rgba(232,238,255,0.88); }
.nye-group { display:flex; flex-direction:column; gap:10px; min-width:0; }
.nye-group-title { margin:0; font-size:13px; line-height:22px; font-weight:500; color:var(--dsw-alias-label-primary); }
.nye-card-pad { padding:14px 16px; }
.nye-status { display:flex; align-items:flex-start; gap:10px; font-size:14px; line-height:22px; color:var(--dsw-alias-label-primary); }
.nye-dot { flex:none; width:8px; height:8px; margin-top:7px; border-radius:50%; background:var(--dsw-alias-state-idle-primary); }
.nye-dot[data-on="true"] { background:var(--dsw-alias-state-success-primary); box-shadow:0 0 0 4px color-mix(in srgb, var(--dsw-alias-state-success-primary) 18%, transparent); }
.nye-divider { height:0.5px; margin:12px 0; background:var(--dsw-alias-border-l2); }
.nye-next { display:flex; align-items:center; justify-content:space-between; gap:16px; flex-wrap:wrap; font-size:13px; line-height:22px; }
.nye-next-label { color:var(--dsw-alias-label-secondary); }
.nye-next-value { color:var(--dsw-alias-label-primary); font-variant-numeric:tabular-nums; }
.nye-preview-body { margin:0 0 14px; font-size:13px; line-height:22px; color:var(--dsw-alias-label-secondary); }
.nye-actions { display:flex; align-items:center; gap:10px; flex-wrap:wrap; }
.nye-button { display:inline-flex; align-items:center; justify-content:center; gap:8px; height:36px; padding:0 16px; border-radius:10px; border:1px solid transparent; background:var(--dsw-alias-brand-primary); color:var(--dsw-alias-label-on-brand, #fff); font-family:inherit; font-size:13px; font-weight:500; line-height:20px; cursor:pointer; transition:filter 0.15s ease, transform 0.15s ease; }
.nye-button:hover:not(:disabled) { filter:brightness(1.08); }
.nye-button:active:not(:disabled) { transform:translateY(1px); }
.nye-button:focus-visible { outline:2px solid var(--dsw-alias-brand-primary); outline-offset:2px; }
.nye-button:disabled { cursor:default; opacity:0.72; }
.nye-button-secondary { background:transparent; border-color:var(--dsw-alias-border-l2); color:var(--dsw-alias-label-primary); }
.nye-button-secondary:hover:not(:disabled) { background:var(--dsw-alias-bg-layer-2); filter:none; }
.nye-button-icon { width:16px; height:16px; flex:none; display:block; }
.nye-button[aria-busy="true"] .nye-button-icon { animation:nye-spin 1.1s linear infinite; }
@keyframes nye-spin { to { transform:rotate(360deg); } }
.nye-notice { margin:12px 0 0; font-size:12.5px; line-height:20px; }
.nye-notice-ok { color:var(--dsw-alias-state-success-primary); }
.nye-notice-error { color:var(--dsw-alias-state-error-primary); }
.nye-footnote { margin:0; font-size:12px; line-height:20px; color:var(--dsw-alias-label-secondary); }
@media (max-width: 520px) { .nye-hero-big { font-size:26px; } }
`

    const OVERLAY_CSS = `
.nye-ov-root { position:fixed; inset:0; z-index:2147483000; overflow:hidden; isolation:isolate; user-select:none; -webkit-user-select:none; -webkit-app-region:no-drag; }
.nye-ov-backdrop { position:absolute; inset:0; pointer-events:none; opacity:0; background:radial-gradient(120% 95% at 50% 42%, rgba(22,26,78,0.84) 0%, rgba(7,10,34,0.93) 55%, rgba(2,3,14,0.97) 100%); animation-name:nye-ov-in, nye-ov-out; animation-duration:0.5s, 0.65s; animation-timing-function:ease, ease; animation-fill-mode:both, forwards; }
@keyframes nye-ov-in { from { opacity:0; } to { opacity:1; } }
@keyframes nye-ov-out { to { opacity:0; } }
.nye-ov-canvas { position:absolute; inset:0; width:100%; height:100%; display:block; pointer-events:none; }
.nye-ov-fallback { position:absolute; left:50%; top:42%; transform:translate(-50%,-50%); width:94%; text-align:center; pointer-events:none; font-family:"Arial Black","Segoe UI Black","Microsoft YaHei",sans-serif; font-weight:900; font-size:clamp(34px, 8vw, 110px); line-height:1.05; letter-spacing:-0.02em; background:linear-gradient(90deg,#ffe66b,#ff7ab8,#66d9ff,#9dffcf); -webkit-background-clip:text; background-clip:text; color:transparent; animation:nye-ov-pop 0.7s cubic-bezier(0.2,1.4,0.4,1) both; }
@keyframes nye-ov-pop { from { opacity:0; transform:translate(-50%,-50%) scale(0.6); } to { opacity:1; transform:translate(-50%,-50%) scale(1); } }
.nye-ov-controls { position:absolute; top:max(18px, var(--dsh-frame-overlay-top, 24px), env(safe-area-inset-top)); right:max(18px, env(safe-area-inset-right)); z-index:2; display:flex; align-items:center; gap:10px; -webkit-app-region:no-drag; }
.nye-ov-btn { height:34px; padding:0 14px; border-radius:999px; border:1px solid rgba(255,255,255,0.28); background:rgba(12,16,44,0.58); color:#f2f5ff; font-family:inherit; font-size:12.5px; line-height:20px; cursor:pointer; -webkit-app-region:no-drag; -webkit-backdrop-filter:blur(8px); backdrop-filter:blur(8px); transition:background 0.15s ease, border-color 0.15s ease; }
.nye-ov-btn:hover { background:rgba(40,48,110,0.74); border-color:rgba(255,255,255,0.52); }
.nye-ov-btn:focus-visible { outline:2px solid #9dffcf; outline-offset:2px; }
.nye-ov-sound { border-color:rgba(255,214,102,0.7); color:#ffe9a8; animation:nye-ov-nudge 1.6s ease-in-out infinite; }
@keyframes nye-ov-nudge { 0%,100% { transform:translateY(0); } 50% { transform:translateY(-2px); } }
.nye-ov-hint { position:absolute; left:50%; bottom:max(20px, env(safe-area-inset-bottom)); transform:translateX(-50%); z-index:2; max-width:92vw; text-align:center; font-size:12px; line-height:18px; letter-spacing:0.04em; color:rgba(225,232,255,0.66); pointer-events:none; text-shadow:0 1px 6px rgba(0,0,0,0.6); }
.nye-cd-layer { position:absolute; inset:0; z-index:1; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:10px; pointer-events:none; }
.nye-cd-title { font-family:"Arial Black","Segoe UI Black","Microsoft YaHei",sans-serif; font-weight:900; font-size:clamp(20px, 3.2vw, 42px); line-height:1.15; letter-spacing:-0.01em; white-space:nowrap; background:linear-gradient(90deg,#ffe66b,#ffb347,#ff7ab8,#c78bff,#66d9ff,#9dffcf); -webkit-background-clip:text; background-clip:text; color:transparent; opacity:0.95; }
.nye-cd-num { font-family:"Arial Black","Segoe UI Black","Impact","Microsoft YaHei",sans-serif; font-weight:900; font-size:clamp(140px, 34vh, 360px); line-height:0.95; letter-spacing:-0.04em; font-variant-numeric:tabular-nums; background:linear-gradient(180deg,#fff8d6 0%,#ffd166 34%,#ff7ab8 72%,#c78bff 100%); -webkit-background-clip:text; background-clip:text; color:transparent; filter:drop-shadow(0 0 28px rgba(255,190,90,0.55)) drop-shadow(0 0 68px rgba(255,90,180,0.32)); animation:nye-cd-pop 0.42s cubic-bezier(0.2,1.5,0.4,1) both; }
@keyframes nye-cd-pop { 0% { opacity:0.25; transform:scale(1.45); } 60% { opacity:1; } 100% { opacity:1; transform:scale(1); } }
.nye-cd-barwrap { width:min(360px, 60vw); height:6px; margin-top:8px; border-radius:999px; overflow:hidden; background:rgba(255,255,255,0.14); box-shadow:0 0 18px rgba(255,180,110,0.15); }
.nye-cd-bar { display:block; width:100%; height:100%; border-radius:inherit; transform-origin:left center; background:linear-gradient(90deg,#ffe66b,#ff7ab8,#66d9ff); animation-name:nye-cd-bar; animation-timing-function:linear; animation-fill-mode:forwards; }
@keyframes nye-cd-bar { from { transform:scaleX(1); } to { transform:scaleX(0); } }
`

    /** Big 10-to-1 countdown layer shown over the dark backdrop before a show begins. */
    function CountdownLayer(props) {
      const durationMs = Math.max(500, Number(props.durationMs) || COUNTDOWN_MS)
      const [seconds, setSeconds] = useState(() => Math.max(1, Math.ceil(durationMs / 1000)))
      useEffect(() => {
        const startedAt = performance.now()
        const tick = () => {
          const left = Math.max(0, durationMs - (performance.now() - startedAt))
          setSeconds(Math.max(1, Math.ceil(left / 1000)))
        }
        tick()
        const id = window.setInterval(tick, 50)
        return () => window.clearInterval(id)
      }, [durationMs])
      return h('div', {
        className: 'nye-cd-layer', role: 'status', 'aria-live': 'assertive', 'aria-label': props.label,
      },
        props.banner ? h('div', { className: 'nye-cd-title' }, props.banner) : null,
        h('div', { className: 'nye-cd-num', key: seconds }, String(seconds)),
        h('div', { className: 'nye-cd-barwrap' },
          h('span', { className: 'nye-cd-bar', style: { animationDuration: durationMs + 'ms' } })
        )
      )
    }

    function FireworkIcon() {
      return h('svg', { className: 'nye-button-icon', viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': 'true' },
        h('g', { stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' },
          h('path', { d: 'M12 3v3.6M12 17.4V21M3 12h3.6M17.4 12H21M5.64 5.64l2.55 2.55M15.81 15.81l2.55 2.55M18.36 5.64l-2.55 2.55M8.19 15.81l-2.55 2.55' })
        ),
        h('circle', { cx: 12, cy: 12, r: 2.2, fill: 'currentColor' })
      )
    }

    /** Same firework motif for the Settings navigation row; it receives { size, active }. */
    function SettingsNavIcon(props) {
      const size = props && typeof props.size === 'number' ? props.size : 16
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': 'true',
        style: { display: 'block' },
      },
        h('g', { stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' },
          h('path', { d: 'M12 3v3.6M12 17.4V21M3 12h3.6M17.4 12H21M5.64 5.64l2.55 2.55M15.81 15.81l2.55 2.55M18.36 5.64l-2.55 2.55M8.19 15.81l-2.55 2.55' })
        ),
        h('circle', { cx: 12, cy: 12, r: 2.2, fill: 'currentColor' })
      )
    }

    /* ------------------------------------------------------------------ */
    /* Settings page (inside DSH Settings)                                 */
    /* ------------------------------------------------------------------ */

    function makeSettingsPage(t, bus, readCurrentSessionId) {
      return function NewYearSettingsPage(props) {
        const uid = useId()
        const closeSettings = props && typeof props.close === 'function' ? props.close : null
        const [now, setNow] = useState(() => new Date())
        const [remote, setRemote] = useState(null)
        const [playing, setPlaying] = useState(false)
        const [notice, setNotice] = useState(null)
        const playTimer = useRef(null)

        useEffect(() => {
          const id = window.setInterval(() => setNow(new Date()), 1000)
          return () => window.clearInterval(id)
        }, [])

        useEffect(() => {
          let alive = true
          const load = () => {
            fetchStatus().then((data) => {
              if (alive) setRemote(data)
            }).catch(() => { /* status is optional; local time still works */ })
          }
          load()
          const id = window.setInterval(load, 15000)
          return () => {
            alive = false
            window.clearInterval(id)
          }
        }, [])

        useEffect(() => () => {
          if (playTimer.current) { window.clearTimeout(playTimer.current); playTimer.current = null }
        }, [])

        // Feedback from the overlay (which now owns the screen because Settings closes for a preview).
        useEffect(() => bus.subscribe((message) => {
          if (!message) return
          if (message.type === 'reminder-result') {
            setNotice(message.ok
              ? { kind: 'ok' }
              : { kind: 'error', detail: message.detail ? String(message.detail) : '' })
          } else if (message.type === 'show-finished') {
            if (playTimer.current) { window.clearTimeout(playTimer.current); playTimer.current = null }
            setPlaying(false)
            setNotice((current) => (current && current.kind === 'ok' ? null : current))
          }
        }), [bus])

        const startPreview = useCallback((plan) => {
          if (playing) return
          setPlaying(true)
          setNotice(null)
          // Start the show and its audio synchronously inside the click gesture.
          bus.emit({ type: 'play', plan, source: 'preview' })
          if (playTimer.current) window.clearTimeout(playTimer.current)
          const totalMs = COUNTDOWN_MS + (plan === 'full' ? SHOW1_MS + STAGE2_MS : (plan === 'stickman' ? STAGE2_MS : SHOW1_MS))
          playTimer.current = window.setTimeout(() => {
            setPlaying(false)
            playTimer.current = null
          }, totalMs + 250)
          requestPreview(readCurrentSessionId()).then((data) => {
            setRemote(data)
            const greeted = Boolean(data) && data.greeted !== false
            bus.emit({ type: 'reminder-result', ok: greeted, detail: greeted ? '' : t('noAgent'), data })
          }).catch((error) => {
            const detail = error && error.message ? error.message : String(error)
            bus.emit({ type: 'reminder-result', ok: false, detail })
          })
          // The Settings modal is portaled above the app frame's overlay layer, so a
          // preview must close Settings first for the show to be visible and clickable.
          if (closeSettings) closeSettings()
        }, [playing, bus, closeSettings, t, readCurrentSessionId])

        const localNewYear = isNewYearDay(now)
        const todayIsNewYear = remote && typeof remote.todayIsNewYear === 'boolean' ? remote.todayIsNewYear : localNewYear
        const previewActive = Boolean(remote && remote.previewUntil && remote.previewUntil > now.getTime())
        const activeNow = todayIsNewYear || previewActive
        const statusText = todayIsNewYear
          ? t('statusOnNewYear')
          : (previewActive ? t('statusPreview') : t('statusIdle'))
        const nextTrigger = formatDate(nextNewYear(now))
        const scheduleId = uid + '-schedule'
        const previewId = uid + '-preview'

        return h('div', { className: 'nye-settings' },
          h('style', null, SETTINGS_CSS),
          h('h2', { className: 'nye-title' }, t('title')),
          h('section', { className: 'nye-card nye-hero' },
            h('div', { className: 'nye-hero-art' },
              h('span', { className: 'nye-hero-big' }, t('banner')),
              h('span', { className: 'nye-hero-sub' }, t('tagline'))
            ),
            h('p', { className: 'nye-hero-desc' }, t('description'))
          ),
          h('section', { className: 'nye-group', 'aria-labelledby': scheduleId },
            h('h3', { className: 'nye-group-title', id: scheduleId }, t('scheduleTitle')),
            h('div', { className: 'nye-card nye-card-pad' },
              h('div', { className: 'nye-status' },
                h('span', { className: 'nye-dot', 'data-on': String(activeNow), 'aria-hidden': 'true' }),
                h('span', null, statusText)
              ),
              h('div', { className: 'nye-divider' }),
              h('div', { className: 'nye-next' },
                h('span', { className: 'nye-next-label' }, t('nextLabel')),
                h('span', { className: 'nye-next-value' }, nextTrigger)
              )
            )
          ),
          h('section', { className: 'nye-group', 'aria-labelledby': previewId },
            h('h3', { className: 'nye-group-title', id: previewId }, t('previewTitle')),
            h('div', { className: 'nye-card nye-card-pad' },
              h('p', { className: 'nye-preview-body' }, t('previewBody')),
              h('div', { className: 'nye-actions' },
                h('button', {
                  type: 'button', className: 'nye-button', onClick: () => startPreview('full'),
                  disabled: playing, 'aria-busy': playing ? 'true' : undefined,
                }, h(FireworkIcon), h('span', null, playing ? t('previewing') : t('previewButton'))),
                h('button', {
                  type: 'button', className: 'nye-button nye-button-secondary', onClick: () => startPreview('stickman'),
                  disabled: playing,
                }, h('span', null, t('previewStickmanButton')))
              ),
              notice
                ? h('p', {
                  className: notice.kind === 'error' ? 'nye-notice nye-notice-error' : 'nye-notice nye-notice-ok',
                  role: notice.kind === 'error' ? 'alert' : 'status',
                }, notice.kind === 'ok' ? t('previewOk') : (t('previewFail') + ' ' + notice.detail))
                : null
            )
          ),
          h('p', { className: 'nye-footnote' }, t('note'))
        )
      }
    }

    /* ------------------------------------------------------------------ */
    /* Frame-wide overlay (renders nothing while idle)                     */
    /* ------------------------------------------------------------------ */

    const STAGE_DURATION = { countdown: COUNTDOWN_MS, fireworks: SHOW1_MS, stickman: STAGE2_MS }

    function makeOverlay(t, bus, readCurrentSessionId) {
      return function NewYearOverlay() {
        const [show, setShow] = useState(null)
        const [step, setStep] = useState(0)
        const [audioBlocked, setAudioBlocked] = useState(false)
        const [audioError, setAudioError] = useState(false)
        const [fallback, setFallback] = useState(false)
        const [reminderNote, setReminderNote] = useState(null)
        const canvasRef = useRef(null)
        const bgmRef = useRef(null)
        const synthRef = useRef(null)
        const seqRef = useRef(0)
        const autoFiredRef = useRef(null)
        const autoGreetTimerRef = useRef(null)

        const finish = useCallback(() => {
          if (autoGreetTimerRef.current !== null) {
            window.clearTimeout(autoGreetTimerRef.current)
            autoGreetTimerRef.current = null
          }
          const bgm = bgmRef.current
          bgmRef.current = null
          if (bgm) { try { bgm.stop(380) } catch { /* ignore */ } }
          const synth = synthRef.current
          synthRef.current = null
          if (synth) { try { synth.dispose() } catch { /* ignore */ } }
          setShow(null)
          setStep(0)
          setAudioBlocked(false)
          setAudioError(false)
          setFallback(false)
          bus.emit({ type: 'show-finished' })
        }, [])

        const startShow = useCallback((request) => {
          const req = request || {}
          const plan = req.plan === 'fireworks' || req.plan === 'stickman' ? req.plan : 'full'
          const stages = ['countdown', ...(plan === 'full' ? ['fireworks', 'stickman'] : [plan])]
          const countdownMs = Number.isFinite(req.countdownMs) && req.countdownMs > 0
            ? Math.max(500, Math.min(COUNTDOWN_MS, req.countdownMs))
            : COUNTDOWN_MS

          // Tear down any previous soundtrack / synth before starting the new show.
          const oldBgm = bgmRef.current
          bgmRef.current = null
          if (oldBgm) { try { oldBgm.stop(0) } catch { /* ignore */ } }
          const oldSynth = synthRef.current
          synthRef.current = null
          if (oldSynth) { try { oldSynth.dispose() } catch { /* ignore */ } }

          setAudioBlocked(false)
          setAudioError(false)
          setFallback(false)
          setReminderNote(null)

          let bgm = null
          bgm = createBgmAudio({
            onBlocked: () => { if (bgmRef.current === bgm) setAudioBlocked(true) },
            onPlaying: () => {
              if (bgmRef.current !== bgm) return
              setAudioBlocked(false)
              setAudioError(false)
            },
            onError: () => { if (bgmRef.current === bgm) setAudioError(true) },
          })
          bgmRef.current = bgm
          const synth = createFireworkSynth()
          synthRef.current = synth
          try { synth.resume() } catch { /* ignore */ }
          // Countdown is silent: only prime the soundtrack muted now. It becomes
          // audible from 0:00 when the countdown stage hands over to the show.
          bgm.primeSilently()

          seqRef.current += 1
          setStep(0)
          setShow({ id: seqRef.current, stages, source: req.source || 'preview', countdownMs })
        }, [])

        const enableSound = useCallback(() => {
          const bgm = bgmRef.current
          if (bgm) { try { bgm.retry() } catch { /* ignore */ } }
          const synth = synthRef.current
          if (synth) { try { synth.resume() } catch { /* ignore */ } }
        }, [])

        // Preview requests and their reminder feedback travel over the in-plugin bus.
        useEffect(() => bus.subscribe((message) => {
          if (!message) return
          if (message.type === 'reminder-result') {
            setReminderNote({ ok: message.ok === true, detail: message.detail ? String(message.detail) : '' })
            return
          }
          if (message.type === 'show-finished') return
          startShow(message)
        }), [bus, startShow])

        // Never leave a detached Audio element or AudioContext playing after an HMR
        // reload, plugin disable, or slot remount removes the overlay.
        useEffect(() => () => {
          if (autoGreetTimerRef.current !== null) {
            window.clearTimeout(autoGreetTimerRef.current)
            autoGreetTimerRef.current = null
          }
          const bgm = bgmRef.current
          bgmRef.current = null
          if (bgm) { try { bgm.stop(0) } catch { /* ignore */ } }
          const synth = synthRef.current
          synthRef.current = null
          if (synth) { try { synth.dispose() } catch { /* ignore */ } }
        }, [])

        // Remember which control opened the show and give focus back when it ends.
        useEffect(() => {
          if (!show) return undefined
          const previous = typeof document !== 'undefined' ? document.activeElement : null
          return () => {
            try { if (previous && typeof previous.focus === 'function') previous.focus() } catch { /* ignore */ }
          }
        }, [show])

        // Automatic trigger: once per browser per year. The countdown is scheduled to
        // begin 10 seconds before local midnight so fireworks hit exactly at 00:00:00;
        // if the page is opened later on January 1, the same show still plays.
        useEffect(() => {
          const check = () => {
            const now = new Date()
            const nowMs = now.getTime()
            let fireYear = null
            let countdownMs = COUNTDOWN_MS
            let greetDelay = 0
            if (isNewYearDay(now)) {
              fireYear = now.getFullYear()
            } else if (now.getMonth() === 11 && now.getDate() === 31) {
              const next = nextNewYear(now)
              const remaining = next.getTime() - nowMs
              if (remaining > 0 && remaining <= COUNTDOWN_MS) {
                fireYear = next.getFullYear()
                countdownMs = Math.max(500, remaining)
                greetDelay = remaining
              }
            }
            if (fireYear === null) return
            if (autoFiredRef.current === fireYear) return
            let already = false
            try {
              already = window.localStorage.getItem(AUTO_KEY) === String(fireYear)
              if (!already) window.localStorage.setItem(AUTO_KEY, String(fireYear))
            } catch { /* storage unavailable: still fire once per mount */ }
            autoFiredRef.current = fireYear
            if (already) return
            const plan = fireYear % 10 === 7 ? 'full' : 'fireworks'
            startShow({ plan, source: 'auto', countdownMs })
            if (autoGreetTimerRef.current !== null) window.clearTimeout(autoGreetTimerRef.current)
            autoGreetTimerRef.current = window.setTimeout(() => {
              autoGreetTimerRef.current = null
              notifyAutoTrigger(readCurrentSessionId()).catch(() => { /* the show still runs if the Host is unreachable */ })
            }, Math.max(0, greetDelay))
          }
          check()
          const id = window.setInterval(check, 250)
          return () => {
            window.clearInterval(id)
            if (autoGreetTimerRef.current !== null) {
              window.clearTimeout(autoGreetTimerRef.current)
              autoGreetTimerRef.current = null
            }
          }
        }, [startShow, readCurrentSessionId])

        // One stage at a time. The canvas node stays mounted between stages.
        useEffect(() => {
          if (!show) return undefined
          const stage = show.stages[step]
          if (!stage) return undefined
          const canvas = canvasRef.current
          if (!canvas) return undefined

          const isCountdown = stage === 'countdown'
          let ctrl = null
          if (!isCountdown) {
            try {
              ctrl = stage === 'fireworks'
                ? startFireworks(canvas, {
                  onBurst: (strength) => {
                    const synth = synthRef.current
                    if (synth) { try { synth.boom(strength) } catch { /* ignore */ } }
                  },
                  getDrumLevel: () => {
                    const bgm = bgmRef.current
                    if (!bgm || typeof bgm.getDrumLevel !== 'function') return 0
                    try { return bgm.getDrumLevel() } catch { return 0 }
                  },
                })
                : startStickman(canvas)
            } catch {
              ctrl = null
            }
            setFallback(!ctrl)
            // The countdown stage just ended (or this is the first visible stage):
            // start the soundtrack from the beginning now, never during the countdown.
            const bgm = bgmRef.current
            if (bgm) { try { bgm.startAudible() } catch { /* ignore */ } }
          }

          const duration = isCountdown ? (show.countdownMs || COUNTDOWN_MS) : STAGE_DURATION[stage]
          const timer = window.setTimeout(() => {
            if (step + 1 < show.stages.length) setStep(step + 1)
            else finish()
          }, duration)
          // Let the soundtrack fade out together with the final scene fade.
          let fadeTimer = null
          if (step + 1 >= show.stages.length) {
            const fadeLead = 480
            fadeTimer = window.setTimeout(() => {
              const bgm = bgmRef.current
              if (bgm) { try { bgm.stop(fadeLead + 60) } catch { /* ignore */ } }
            }, Math.max(0, duration - fadeLead))
          }
          const onKeyDown = (event) => {
            if (event.key === 'Escape') {
              event.preventDefault()
              finish()
            }
          }
          window.addEventListener('keydown', onKeyDown)
          return () => {
            window.clearTimeout(timer)
            if (fadeTimer !== null) window.clearTimeout(fadeTimer)
            window.removeEventListener('keydown', onKeyDown)
            if (ctrl) { try { ctrl.dispose() } catch { /* ignore */ } }
          }
        }, [show, step, finish])

        if (!show) return null
        const stage = show.stages[step] || show.stages[0]
        const countdownMs = show.countdownMs || COUNTDOWN_MS
        const totalMs = show.stages.reduce((sum, name) => sum + (name === 'countdown' ? countdownMs : (STAGE_DURATION[name] || 0)), 0)
        let hint = t('skipHint')
        if (fallback) hint = t('noWebgl') + ' ' + hint
        if (audioError) hint = t('audioFailed') + ' · ' + hint
        if (reminderNote) {
          hint += ' · ' + (reminderNote.ok ? t('reminderActive') : (t('reminderFailed') + reminderNote.detail))
        }

        return h('div', {
          className: 'nye-ov-root', role: 'dialog', 'aria-modal': 'true',
          'aria-label': t('overlayLabel') + ' — ' + t('banner'),
        },
          h('style', null, OVERLAY_CSS),
          h('div', {
            className: 'nye-ov-backdrop',
            style: { animationDelay: '0s, ' + Math.max(0, totalMs - 650) + 'ms' },
          }),
          h('canvas', { ref: canvasRef, className: 'nye-ov-canvas', 'aria-hidden': 'true' }),
          stage === 'countdown'
            ? h(CountdownLayer, { durationMs: countdownMs, banner: t('banner'), label: t('countdownLabel') })
            : null,
          fallback && stage !== 'countdown'
            ? h('div', { className: 'nye-ov-fallback' }, stage === 'fireworks' ? t('fallbackTitle') : t('fallbackSwap'))
            : null,
          h('div', { className: 'nye-ov-controls' },
            audioBlocked || audioError
              ? h('button', { type: 'button', className: 'nye-ov-btn nye-ov-sound', onClick: enableSound }, t('enableSound'))
              : null,
            h('button', { type: 'button', className: 'nye-ov-btn nye-ov-skip', onClick: finish, autoFocus: true }, t('skip'))
          ),
          h('div', { className: 'nye-ov-hint', role: 'status' }, hint)
        )
      }
    }

    /* ------------------------------------------------------------------ */
    /* Client plugin entry                                                 */
    /* ------------------------------------------------------------------ */

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        const t = ctx.locale.bind(NS)
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'new-year-easter-egg: dictionaries')
        const bus = createBus()

        // Only the conversation currently selected in the main view may receive the
        // model's proactive greeting. uiWorkspace keeps that selection in its store.
        const readCurrentSessionId = () => {
          try {
            const uiWorkspace = typeof ctx.get === 'function' ? ctx.get('uiWorkspace') : null
            const store = uiWorkspace && uiWorkspace.selection
            const snapshot = store && typeof store.getSnapshot === 'function' ? store.getSnapshot() : null
            return snapshot && typeof snapshot.sessionId === 'string' && snapshot.sessionId.length > 0
              ? snapshot.sessionId
              : null
          } catch {
            return null
          }
        }

        const SettingsPage = makeSettingsPage(t, bus, readCurrentSessionId)
        const Overlay = makeOverlay(t, bus, readCurrentSessionId)

        // The plugin's only panel lives inside DSH Settings -> New Year easter egg.
        ctx.slots.inject('settings.section', () => ctx.slots.register({
          name: 'settings.section',
          id: 'new-year-easter-egg',
          order: 900,
          label: () => t('nav'),
          locale: NS,
        }, SettingsPage))

        ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
          name: 'settings.section.icon',
          id: 'new-year-easter-egg',
          order: 900,
        }, SettingsNavIcon))

        // Full-screen visual show; renders null while nothing is playing.
        ctx.slots.inject('shell.overlay', () => ctx.slots.register({
          name: 'shell.overlay',
          id: 'new-year-easter-egg-overlay',
          order: 1000,
        }, Overlay))
      },
    }
  },
})
