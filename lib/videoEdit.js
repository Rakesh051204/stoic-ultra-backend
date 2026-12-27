import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import ffmpegStatic from 'ffmpeg-static';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UP = path.join(__dirname, '..', 'uploads');
const OUT = path.join(UP, 'edited');
try { fs.mkdirSync(OUT, { recursive: true }); } catch (_e) {}

export const editedStatic = express.static(OUT, { maxAge: '1h' });

const EDIT_RE = /\b(edit|trim|cut|crop|speed up|slow ?motion|slow down|filter|caption|subtitle|reel|vertical|9:16|16:9|mute|black and white|b&w|grayscale|greyscale|warm|cool|vivid|mirror|flip|blur|brighten|\d(?:\.\d+)?x)\b/i;
const ASK_RE = /\b(what|why|how|explain|describe|summar\w*|analy\w*|tell me|transcrib\w*|translate)\b/i;

function isVideoAtt(a) {
  return !!a && (a.type === 'video' || /^video\//.test(String(a.mimetype || a.mimeType || '')));
}

export function isVideoEditRequest(message, attachments) {
  const m = String(message || '');
  return (attachments || []).some(isVideoAtt) && EDIT_RE.test(m) && !ASK_RE.test(m);
}

function resolvePath(a) {
  for (const k of ['path', 'filePath', 'filepath', 'fullPath']) {
    if (a[k] && fs.existsSync(a[k])) return a[k];
  }
  const id = String(a.id || '');
  if (!id) return '';
  const walk = (dir, d) => {
    let list = [];
    try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch (_e) { return ''; }
    for (const e of list) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (d < 3 && e.name !== 'edited') { const r = walk(p, d + 1); if (r) return r; }
      } else if (e.name.startsWith(id) && /\.(mp4|mov|webm|mkv|avi|m4v)$/i.test(e.name)) return p;
    }
    return '';
  };
  return walk(UP, 0);
}

function parseEdit(message) {
  const raw = String(message || '');
  const m = raw.toLowerCase();
  const o = { vf: [], ss: null, to: null, speed: 1, mute: false, W: 0, H: 0, caption: '', ops: [] };
  let x;
  if ((x = m.match(/(?:from|between)\s+(\d+(?:\.\d+)?)\s*(?:s|sec\w*)?\s*(?:to|and|-)\s*(\d+(?:\.\d+)?)/))) {
    o.ss = +x[1]; o.to = +x[2]; o.ops.push('trim ' + x[1] + 's to ' + x[2] + 's');
  } else if ((x = m.match(/(?:trim|cut|remove|skip)\s+(?:the\s+)?first\s+(\d+(?:\.\d+)?)\s*(?:s|sec)/))) {
    o.ss = +x[1]; o.ops.push('removed first ' + x[1] + 's');
  } else if ((x = m.match(/(?:keep|only|first)\s+(?:the\s+)?(?:first\s+)?(\d+(?:\.\d+)?)\s*(?:s|sec)/))) {
    o.to = +x[1]; o.ops.push('kept first ' + x[1] + 's');
  }
  if ((x = m.match(/(\d+(?:\.\d+)?)\s*x\b/))) {
    o.speed = Math.min(8, Math.max(0.125, +x[1])); o.ops.push('speed ' + o.speed + 'x');
  } else if (/slow ?motion|slow down|slower/.test(m)) { o.speed = 0.5; o.ops.push('slow motion 0.5x'); }
  else if (/speed up|faster|fast forward/.test(m)) { o.speed = 2; o.ops.push('speed 2x'); }
  if (/black ?(?:and|&|n) ?white|b&w|\bbw\b|gr[ae]yscale/.test(m)) { o.vf.push('hue=s=0'); o.ops.push('black and white'); }
  else if (/\bwarm\b/.test(m)) { o.vf.push('colorbalance=rs=.12:bs=-.12,eq=saturation=1.2'); o.ops.push('warm look'); }
  else if (/\bcool\b/.test(m)) { o.vf.push('colorbalance=rs=-.1:bs=.12'); o.ops.push('cool look'); }
  else if (/vivid|saturat/.test(m)) { o.vf.push('eq=contrast=1.15:saturation=1.5'); o.ops.push('vivid colours'); }
  if (/bright(?:en)?/.test(m)) { o.vf.push('eq=brightness=0.08'); o.ops.push('brighter'); }
  if (/mirror|flip/.test(m)) { o.vf.push('hflip'); o.ops.push('mirrored'); }
  if (/\bblur/.test(m)) { o.vf.push('boxblur=4'); o.ops.push('blur'); }
  if (/reel|vertical|9:16|shorts|tiktok|story/.test(m)) { o.W = 720; o.H = 1280; o.ops.push('reel 9:16'); }
  else if (/square|1:1/.test(m)) { o.W = 720; o.H = 720; o.ops.push('square 1:1'); }
  else if (/\bwide\b|16:9|landscape|youtube/.test(m)) { o.W = 1280; o.H = 720; o.ops.push('wide 16:9'); }
  if (/\bmute\b|remove (?:the )?(?:audio|sound)|no (?:audio|sound)/.test(m)) { o.mute = true; o.ops.push('muted'); }
  if (/caption|text|title|subtitle|write/.test(m) && (x = raw.match(/["\u201c\u2018']([^"\u201d\u2019']{1,80})["\u201d\u2019']/))) {
    o.caption = x[1]; o.ops.push('caption "' + x[1] + '"');
  }
  /* EXTRA-EDITS */
  if (/cinematic|movie look|film look/.test(m)) { o.vf.push('eq=contrast=1.12:saturation=0.92,colorbalance=rs=.05:bs=-.05,vignette'); o.ops.push('cinematic look'); }
  if (/vintage|retro|old film/.test(m)) { o.vf.push('curves=preset=vintage'); o.ops.push('vintage look'); }
  if (/sharp(?:en)?/.test(m)) { o.vf.push('unsharp=5:5:1.0'); o.ops.push('sharpened'); }
  if (/fade/.test(m)) { o.vf.push('fade=t=in:st=0:d=1'); o.ops.push('fade in'); }
  if (/zoom/.test(m)) { o.vf.push('crop=trunc(iw/1.25/2)*2:trunc(ih/1.25/2)*2,scale=trunc(iw*1.25/2)*2:trunc(ih*1.25/2)*2'); o.ops.push('zoom 1.25x'); }
  if (/rotate/.test(m)) { o.vf.push('transpose=1'); o.ops.push('rotated 90 degrees'); }
  if (/darken|darker/.test(m)) { o.vf.push('eq=brightness=-0.08'); o.ops.push('darker'); }
  if (/contrast/.test(m)) { o.vf.push('eq=contrast=1.25'); o.ops.push('more contrast'); }
  return o;
}

function atempoChain(s) {
  const a = [];
  while (s > 2) { a.push('atempo=2'); s /= 2; }
  while (s < 0.5) { a.push('atempo=0.5'); s /= 0.5; }
  a.push('atempo=' + s.toFixed(3));
  return a.join(',');
}

function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    const p = spawn(ffmpegStatic, args, { windowsHide: true });
    let err = '';
    p.stderr.on('data', (d) => { err += d.toString(); });
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(err.slice(-400) || ('ffmpeg exit ' + code)))));
  });
}

function buildArgs(o, input, outFile, captionFile) {
  const vf = o.vf.slice();
  if (o.W && o.H) vf.push('scale=' + o.W + ':' + o.H + ':force_original_aspect_ratio=increase,crop=' + o.W + ':' + o.H);
  if (o.speed !== 1) vf.push('setpts=' + (1 / o.speed).toFixed(4) + '*PTS');
  if (captionFile) {
    const font = process.platform === 'win32' ? 'C\\:/Windows/Fonts/arialbd.ttf' : '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf';
    const tf = captionFile.replace(/\\/g, '/').replace(/:/g, '\\:');
    vf.push("drawtext=fontfile='" + font + "':textfile='" + tf + "':fontsize=h/18:fontcolor=white:borderw=3:bordercolor=black:x=(w-text_w)/2:y=h*0.82");
  }
  const args = ['-y', '-hide_banner', '-loglevel', 'error'];
  if (o.ss != null) args.push('-ss', String(o.ss));
  if (o.to != null) args.push('-to', String(o.to));
  args.push('-i', input);
  if (vf.length) args.push('-vf', vf.join(','));
  if (o.mute) args.push('-an');
  else if (o.speed !== 1) args.push('-af', atempoChain(o.speed));
  args.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p', '-movflags', '+faststart');
  if (!o.mute) args.push('-c:a', 'aac', '-b:a', '128k');
  args.push(outFile);
  return args;
}

export async function runVideoEdit({ message, attachments, send, base }) {
  const say = (t) => send('token', { text: t });
  try {
    const vids = (attachments || []).filter(isVideoAtt);
    const a = vids[vids.length - 1];
    const input = a ? resolvePath(a) : '';
    if (!input) { say('I could not find the uploaded video file on the server. Attach it again and retry.'); return true; }
    const o = parseEdit(message);
    if (!o.ops.length) {
      say('I can edit this video. Tell me what to change, for example:\n\n- trim first 5 seconds, or keep first 10 seconds\n- 2x speed, or slow motion\n- black and white, warm, cool, vivid, mirror, blur\n- make it a reel (9:16), wide (16:9) or square\n- caption "Your text"\n- mute');
      return true;
    }
    const stamp = String(a.id || 'v').slice(0, 8) + '_' + Date.now();
    const outName = 'edit_' + stamp + '.mp4';
    const outFile = path.join(OUT, outName);
    let note = '';
    let capFile = '';
    if (o.caption) { capFile = path.join(OUT, 'cap_' + stamp + '.txt'); fs.writeFileSync(capFile, o.caption, 'utf8'); }
    try {
      await runFfmpeg(buildArgs(o, input, outFile, capFile));
    } catch (e1) {
      if (!capFile) throw e1;
      console.error('[videoedit] caption failed, retrying without:', e1.message);
      await runFfmpeg(buildArgs(o, input, outFile, ''));
      note = '\n\nThe caption could not be drawn on this machine, so the rest of the edit was applied without it.';
    }
    if (capFile) { try { fs.unlinkSync(capFile); } catch (_e) {} }
    const url = base + '/api/edited/' + outName;
    say('Your edited video is ready.\n\nApplied: ' + o.ops.join(', ') + '.\n\n[Open edited video](' + url + ')' + note);
    return true;
  } catch (e) {
    console.error('[videoedit] failed:', e.stack || e.message);
    say('The video edit failed: ' + String(e.message || e).slice(0, 200));
    return true;
  }
}