import { unzipSync } from 'fflate'

export const FILE_LIMIT = 64 * 1024 * 1024
const MAX_INFLATED = 12 * 1024 * 1024
export function decode(bytes: Uint8Array) {
  const hasBom = bytes[0] === 0xff && bytes[1] === 0xfe
  if (hasBom || (bytes[0] === 0xfe && bytes[1] === 0xff))
    return new TextDecoder(hasBom ? 'utf-16le' : 'utf-16be').decode(bytes)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('gb18030').decode(bytes)
  }
}
export const likelyChat = /\.(txt|json|jsonl|html?|xml|csv|md|js|log)$/i
export function checkArchive(data: Uint8Array, allowed: RegExp = likelyChat, max = MAX_INFLATED) {
  if (data.length > FILE_LIMIT) throw new Error('文件超过 64 MB，请分批选择文字消息')
  const view = new DataView(data.buffer, data.byteOffset, data.length)
  const int = (n: number) => view.getUint32(n, true),
    short = (n: number) => view.getUint16(n, true)
  let pos = data.length - 22
  while (pos >= 0 && pos >= data.length - 65557 && int(pos) !== 0x06054b50) pos--
  if (pos < 0 || int(pos) !== 0x06054b50) throw new Error('文件不完整或不是 ZIP，请重新从微信分享')
  const count = short(pos + 10)
  if (count > 2048) throw new Error('压缩包条目过多，请拆分记录')
  let i = int(pos + 16),
    size = 0,
    matched = 0
  const names = new Set<string>()
  for (let n = 0; n < count; n++) {
    if (i + 46 > pos || int(i) !== 0x02014b50) throw new Error('无法读取 ZIP 目录')
    const len = short(i + 28)
    const name = decode(data.subarray(i + 46, i + 46 + len))
    if (
      allowed.test(name) &&
      !/(^|\/)(__MACOSX|\.{1,2}|__proto__|constructor|prototype)(\/|$)/i.test(name)
    ) {
      if (short(i + 8) & 1) throw new Error('暂不支持加密的 ZIP，请选择微信直接导出的文件')
      if (![0, 8].includes(short(i + 10))) throw new Error('不支持该 ZIP 的压缩方式')
      const offset = int(i + 42)
      if (
        offset + 30 >= pos ||
        int(offset) !== 0x04034b50 ||
        offset + 30 + short(offset + 26) + short(offset + 28) + int(i + 20) > pos
      )
        throw new Error('ZIP 内容损坏')
      size += int(i + 24)
      if (size > max || ++matched > 300) throw new Error('文本内容过大，请分批导入')
      names.add(name)
    }
    i += 46 + len + short(i + 30) + short(i + 32)
  }
  return names
}
export function extractChat(data: Uint8Array) {
  const names = checkArchive(data)
  if (!names.size) throw new Error('未找到可读文字记录。请在微信中选择含文字的消息，重新分享 ZIP')
  // In-memory only. No archive path is used as a filesystem path.
  const items = unzipSync(data, {
    filter: (f) =>
      likelyChat.test(f.name) &&
      !/(^|\/)(__MACOSX|\.{1,2}|__proto__|constructor|prototype)(\/|$)/i.test(f.name) &&
      f.originalSize <= MAX_INFLATED,
  })
  let size = 0
  return Object.entries(items).map(([name, buf]) => {
    size += buf.length
    if (size > MAX_INFLATED) throw new Error('文本过大，请分批导入')
    return { name, text: decode(buf).replace(/\0/g, '').trim() }
  })
}
export function htmlDoc(html: string) {
  // Strip resource tags before parsing. Never attach imported markup to the live document.
  const safe = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<(img|link|meta|base|frame|iframe|video|audio|object|embed|source|input)\b[^>]*>/gi, '')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, '')
  return new DOMParser().parseFromString(safe, 'text/html')
}
export function textOf(el: Element | null): string {
  if (!el) return ''
  const temp = el.cloneNode(true) as Element
  temp.querySelectorAll('br').forEach((x) => x.replaceWith('\n'))
  temp.querySelectorAll('div,li,p,tr').forEach((x) => x.append('\n'))
  return (temp.textContent || '')
    .replace(/\u00a0/g, ' ')
    .replace(/\n[\t ]*\n+/g, '\n')
    .trim()
}
