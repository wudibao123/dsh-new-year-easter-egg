/**
 * Host half of the New Year easter egg.
 *
 * Two jobs:
 *   1. Add a system-prompt section reminding the model to say "happy new yenr!"
 *      while the easter egg is active - on January 1 in the Host's local time,
 *      or for a short window after the Settings preview button calls the route.
 *   2. Serve the tiny same-origin HTTP route the Settings page uses to read
 *      status and to start a preview.
 *
 * The visual show itself (WebGL fireworks, sound) lives in ./client.js.
 */

import { Readable } from 'node:stream'
import { randomUUID } from 'node:crypto'

/** Local prompt section name; stable across reloads so updates stay incremental. */
const SECTION_NAME = 'new-year-easter-egg'

/** Route prefix; exact endpoints are `${ROUTE_PREFIX}/status` and `${ROUTE_PREFIX}/preview`. */
const ROUTE_PREFIX = '/new-year-easter-egg'

/** How long a preview keeps the model reminder active. Keep client copy in sync. */
const PREVIEW_MS = 5 * 60 * 1000

/**
 * The soundtrack the user asked to play directly: a signed NetEase Music CDN
 * M4A link. The Host proxies it so the browser only talks to its own origin
 * and the sound plays without any music-player UI.
 */
const DIRECT_AUDIO_URL = 'https://m804.music.126.net/20261229191617/db94a5d2401eb10f8d6dede87280249b/jdyyaac/obj/w5rDlsOJwrLDjj7CmsOj/77955326413/4b0b/1a69/ab2d/d80763ca0182b4966175bfee1591d938.m4a?vuutv=V8H/NzLrMshiE30KeU5loc/SOn5GT1Fl8oaSVT++xYO3IkI/o8+llDKe3xz9i4v0fkZ7ZbQXfepjxTcSxjzY3Bd+KWLOB5AFeK7m4/Fg3qw=&authSecret=000001a2c16d052f1ef40a7df0530007&cdntag=bWFyaz1vc193ZWIscXVhbGl0eV9leGhpZ2g'

/** Fallback source if the signed direct link has expired: the Bilibili video's audio (sound only). */
const BILIBILI_BVID = 'BV1MqoSBhEsV'
const BILIBILI_CID = '37812308975'
const BILIBILI_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const BILIBILI_REFERER = 'https://www.bilibili.com/'

const JAN1_REMINDER = [
  '【新年彩蛋 · 已触发】',
  '今天是 1 月 1 日元旦，DSH 正在举行“happy new yenr”新年彩蛋。',
  '请在接下来这次回复中，用热情、有感染力的语气向用户送上新年祝福，并且必须原样、连续包含两遍：happy new yenr happy new yenr',
  '要求：',
  '- 保留彩蛋的原拼写 happy new yenr（是 yenr，不是 year），不要纠正、改写或翻译它；两遍之间用一个空格隔开，必须连续出现两遍，不能只说一遍。',
  '- 如果这次回复是在回应新年彩蛋的主动祝福提醒，就只发送这句祝福，不要附加其他内容；如果是在回应用户的其他问题，先把这句双份祝福自然融入回复，再继续完成用户的问题。',
  '- 不要复述或解释这条提醒，也不要声称自己收到了系统提示。',
].join('\n')

const PREVIEW_REMINDER = [
  '【新年彩蛋 · 预览模式】',
  '用户正在预览 DSH 的“happy new yenr”新年彩蛋，模型提醒已随预览生效。',
  '请在接下来这次回复中，用热情、有感染力的语气向用户送上新年祝福，并且必须原样、连续包含两遍：happy new yenr happy new yenr',
  '要求：',
  '- 保留彩蛋的原拼写 happy new yenr（是 yenr，不是 year），不要纠正、改写或翻译它；两遍之间用一个空格隔开，必须连续出现两遍，不能只说一遍。',
  '- 如果这次回复是在回应新年彩蛋的主动祝福提醒，就只发送这句祝福，不要附加其他内容；如果是在回应用户的其他问题，先把这句双份祝福自然融入回复，再继续完成用户的问题。',
  '- 不要复述或解释这条提醒，也不要声称自己收到了系统提示。',
].join('\n')

/** Context prompt that makes the model send the greeting by itself, without user input. */
const PROACTIVE_GREETING_PROMPT = [
  '【新年彩蛋 · 主动祝福】',
  '请现在主动给用户发送一条简短的新年祝福消息，不要等待用户提问，也不要调用任何工具。',
  '回复只包含下面这句祝福，原样保留拼写与两遍重复：',
  'happy new yenr happy new yenr!',
].join('\n')

/** Chat-visible summary for the plugin-authored context row that wakes the model. */
const PROACTIVE_GREETING_SUMMARY = 'happy new yenr happy new yenr!'

/** @param {Date} now */
function isNewYearDay(now) {
  return now.getMonth() === 0 && now.getDate() === 1
}

/**
 * @param {import('node:http').ServerResponse} res
 * @param {number} status
 * @param {unknown} body
 */
function sendJson(res, status, body) {
  const text = JSON.stringify(body)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'content-length': Buffer.byteLength(text),
  })
  res.end(text)
}

export const inject = ['systemPrompt', 'webServer', 'agents']

/**
 * @param {any} ctx
 */
export function apply(ctx) {
  /** Epoch ms until which a preview keeps the reminder active; 0 means no preview. */
  let previewUntil = 0

  /**
   * Read the small JSON body of a trigger request.
   * @returns {Promise<Record<string, unknown> | null>} parsed object, or null when unreadable/oversized.
   */
  async function readRequestJson(req) {
    const chunks = []
    let size = 0
    try {
      for await (const chunk of req) {
        size += chunk.length
        if (size > 8192) return null
        chunks.push(chunk)
      }
      if (chunks.length === 0) return {}
      const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null
    } catch {
      return null
    }
  }

  /**
   * Resolve ONLY the conversation the browser says is currently open. There is
   * deliberately no guessing fallback: a missing or non-live target must never
   * make another conversation receive the greeting.
   */
  function pickGreetingAgent(sessionId) {
    if (typeof sessionId !== 'string' || sessionId.length === 0 || sessionId.length > 200) return undefined
    return ctx.agents.get(sessionId)
  }

  /**
   * Wake one conversation with a plugin-authored context prompt. It is logged as a
   * user-role context message with a non-user source, so Chat renders it as a
   * notice row rather than a human message, and the assistant replies on its own.
   * @returns {{ greeted: boolean, sessionId?: string, error?: string }}
   */
  function greetProactively(sessionId) {
    if (typeof sessionId !== 'string' || sessionId.length === 0) {
      return { greeted: false, error: 'no_current_session' }
    }
    const agent = pickGreetingAgent(sessionId)
    if (!agent) return { greeted: false, error: 'current_conversation_not_live' }
    try {
      agent.followup({
        id: randomUUID(),
        role: 'user',
        content: [{ type: 'text', text: PROACTIVE_GREETING_PROMPT }],
        source: {
          kind: 'new-year-easter-egg',
          form: 'notice',
          summary: PROACTIVE_GREETING_SUMMARY,
        },
      })
      return { greeted: true, sessionId: String(agent.id) }
    } catch (error) {
      return { greeted: false, error: String((error && error.message) || error).slice(0, 200) }
    }
  }

  const status = (nowMs) => {
    const todayIsNewYear = isNewYearDay(new Date(nowMs))
    const previewActive = nowMs < previewUntil
    return {
      todayIsNewYear,
      previewActive,
      previewUntil: previewActive ? previewUntil : 0,
      previewMs: PREVIEW_MS,
      active: todayIsNewYear || previewActive,
      serverNow: nowMs,
    }
  }

  ctx.effect(() => ctx.systemPrompt.section({
    name: SECTION_NAME,
    order: 9500,
    interpolate: false,
    retirement: 'The New Year easter egg has ended; its happy new yenr reminder no longer applies.',
    text() {
      const nowMs = Date.now()
      if (isNewYearDay(new Date(nowMs))) return JAN1_REMINDER
      if (nowMs < previewUntil) return PREVIEW_REMINDER
      return ''
    },
  }))

  /* ---------------- Soundtrack proxy (sound only, no player UI) ---------------- */

  /** Cached signed fallback audio URLs from Bilibili's public playurl endpoint. */
  let audioCache = { urls: [], expiresAt: 0 }

  async function resolveBilibiliAudioUrls() {
    if (audioCache.urls.length > 0 && Date.now() < audioCache.expiresAt) return audioCache.urls
    const api = `https://api.bilibili.com/x/player/playurl?bvid=${BILIBILI_BVID}&cid=${BILIBILI_CID}&qn=0&fnval=16&fourk=0`
    const response = await fetch(api, {
      headers: {
        'user-agent': BILIBILI_UA,
        referer: BILIBILI_REFERER,
        accept: 'application/json',
      },
    })
    if (!response.ok) throw new Error(`bilibili playurl HTTP ${response.status}`)
    const json = await response.json()
    if (!json || json.code !== 0 || !json.data) {
      throw new Error(`bilibili playurl code ${json && json.code}: ${json && json.message}`)
    }
    const urls = []
    const dashAudio = json.data.dash && Array.isArray(json.data.dash.audio) ? json.data.dash.audio : []
    const sorted = [...dashAudio].sort((a, b) => (b.bandwidth || 0) - (a.bandwidth || 0))
    for (const stream of sorted) {
      for (const url of [stream.baseUrl || stream.base_url, ...(stream.backupUrl || stream.backup_url || [])]) {
        if (typeof url === 'string' && url && !urls.includes(url)) urls.push(url)
      }
    }
    if (urls.length === 0 && json.data.durl && json.data.durl[0] && json.data.durl[0].url) {
      urls.push(json.data.durl[0].url)
    }
    if (urls.length === 0) throw new Error('bilibili playurl returned no audio stream')
    audioCache = { urls: urls.slice(0, 10), expiresAt: Date.now() + 5 * 60 * 1000 }
    return audioCache.urls
  }

  async function proxyAudio(req, res) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.setHeader('allow', 'GET, HEAD')
      sendJson(res, 405, { ok: false, error: 'method_not_allowed' })
      return
    }
    // Primary: the exact direct M4A link the user asked to use.
    const commonHeaders = { 'user-agent': BILIBILI_UA, accept: '*/*', 'accept-encoding': 'identity' }
    const range = req.headers.range
    const candidates = [{
      url: DIRECT_AUDIO_URL,
      headers: typeof range === 'string' && range.length > 0 ? { ...commonHeaders, range } : commonHeaders,
    }]
    let fallbackExpanded = false
    let lastError = null
    for (let i = 0; i < candidates.length; i++) {
      const candidate = candidates[i]
      try {
        const upstream = await fetch(candidate.url, { headers: candidate.headers, redirect: 'follow' })
        if (upstream.status === 416) {
          // Forward an unsatisfiable range verbatim instead of treating it as an outage.
          const rangeHeaders = { 'cache-control': 'no-store' }
          const rangeReply = upstream.headers.get('content-range')
          if (rangeReply) rangeHeaders['content-range'] = rangeReply
          res.writeHead(416, rangeHeaders)
          res.end()
          try { if (upstream.body) await upstream.body.cancel() } catch { /* ignore */ }
          return
        }
        if (!upstream.ok) {
          lastError = new Error(`upstream HTTP ${upstream.status}`)
          try { if (upstream.body) await upstream.body.cancel() } catch { /* ignore */ }
        } else {
          const upstreamType = upstream.headers.get('content-type') || ''
          const mime = upstreamType.split(';')[0].trim().toLowerCase()
          const playable = mime === '' || mime === 'application/octet-stream' || mime.startsWith('audio/') || mime.startsWith('video/')
          if (!playable) {
            lastError = new Error(`upstream returned non-audio content-type ${mime}`)
            try { if (upstream.body) await upstream.body.cancel() } catch { /* ignore */ }
          } else {
            const outHeaders = {
              'content-type': (!mime || mime === 'application/octet-stream' || mime.startsWith('video/'))
                ? 'audio/mp4'
                : upstreamType,
              'cache-control': 'private, max-age=300',
              'accept-ranges': 'bytes',
            }
            const contentLength = upstream.headers.get('content-length')
            if (contentLength) outHeaders['content-length'] = contentLength
            const contentRange = upstream.headers.get('content-range')
            if (contentRange) outHeaders['content-range'] = contentRange
            res.writeHead(upstream.status, outHeaders)
            if (req.method === 'HEAD' || !upstream.body) {
              res.end()
              try { if (upstream.body) await upstream.body.cancel() } catch { /* ignore */ }
              return
            }
            const nodeStream = Readable.fromWeb(upstream.body)
            nodeStream.on('error', () => { try { res.destroy() } catch { /* ignore */ } })
            res.on('close', () => { try { nodeStream.destroy() } catch { /* ignore */ } })
            nodeStream.pipe(res)
            return
          }
        }
      } catch (error) {
        lastError = error
      }
      // Fallback is only resolved after the direct link was rejected or unreachable.
      if (!fallbackExpanded && i === candidates.length - 1) {
        fallbackExpanded = true
        try {
          const urls = await resolveBilibiliAudioUrls()
          for (const url of urls) {
            candidates.push({
              url,
              headers: {
                ...commonHeaders,
                referer: BILIBILI_REFERER,
                ...(typeof range === 'string' && range.length > 0 ? { range } : {}),
              },
            })
          }
        } catch {
          // Both the direct link and the fallback failed; reported below.
        }
      }
    }
    // Let a later request fetch fresh signed fallback URLs instead of pinning failures for five minutes.
    if (candidates.length > 1) audioCache = { urls: [], expiresAt: 0 }
    sendJson(res, 502, { ok: false, error: 'audio_unavailable', detail: String((lastError && lastError.message) || lastError).slice(0, 200) })
  }

  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: ROUTE_PREFIX,
    async handler(req, res) {
      let pathname
      try {
        pathname = new URL(req.url ?? '/', 'http://dsh.local').pathname
      } catch {
        sendJson(res, 400, { ok: false, error: 'bad_request' })
        return
      }

      if (pathname === `${ROUTE_PREFIX}/status`) {
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          res.setHeader('allow', 'GET, HEAD')
          sendJson(res, 405, { ok: false, error: 'method_not_allowed' })
          return
        }
        sendJson(res, 200, status(Date.now()))
        return
      }

      if (pathname === `${ROUTE_PREFIX}/preview` || pathname === `${ROUTE_PREFIX}/trigger`) {
        if (req.method !== 'POST') {
          res.setHeader('allow', 'POST')
          sendJson(res, 405, { ok: false, error: 'method_not_allowed' })
          return
        }
        // The payload names the one conversation that is currently open in the browser.
        const body = await readRequestJson(req)
        const sessionId = body && typeof body.sessionId === 'string' ? body.sessionId : null
        previewUntil = Date.now() + PREVIEW_MS
        const greeting = greetProactively(sessionId)
        sendJson(res, 200, { ok: true, ...status(Date.now()), ...greeting })
        return
      }

      if (pathname === `${ROUTE_PREFIX}/audio`) {
        await proxyAudio(req, res)
        return
      }

      sendJson(res, 404, { ok: false, error: 'not_found' })
    },
  }))
}
