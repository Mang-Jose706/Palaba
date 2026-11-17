// Builds a SIA 101 Word file from the Markdown file next to it.
// Usage: node scripts/build-docs.mjs [name] [outputPath]
//   name defaults to 01-system-concept (docs/sia101/<name>.md -> docs/sia101/<name>.docx)
// Handles only the Markdown used in those files: ## and ### headings, paragraphs,
// bullet and numbered lists, tables (a cell may hold <br> line breaks and an image),
// fenced code blocks, images with a caption, **bold**, *italic*, `code`, and the
// markers \newpage (end of cover), \landscape, \portrait and \small (next table at 11 pt).

import { readFileSync, writeFileSync } from 'node:fs'
import {
  AlignmentType, BorderStyle, Document, Footer, Header, ImageRun, LevelFormat, LineRuleType, Packer,
  PageNumber, PageOrientation, Paragraph, Table, TableCell, TableRow, TabStopType, TextRun, WidthType,
} from 'docx'

const DIR = 'docs/sia101/'
const NAME = process.argv[2] ?? '01-system-concept'
const SRC = `${DIR}${NAME}.md`
const OUT = process.argv[3] ?? `${DIR}${NAME}.docx`
const FONT = 'Arial'
const SIZE = 24 // 12 pt, in half-points
const DOUBLE = { line: 480, lineRule: LineRuleType.AUTO, before: 0, after: 0 }
const SINGLE = { line: 240, lineRule: LineRuleType.AUTO, before: 0, after: 0 }
const WIDTH = { portrait: 9026, landscape: 13958 } // A4 minus 1-inch margins, in twips

const readPng = (path) => {
  const buf = readFileSync(path)
  return { buf, w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) }
}

function runs(text, extra = {}) {
  const out = []
  const re = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g
  for (const part of text.split(re)) {
    if (!part) continue
    const base = { font: FONT, size: SIZE, ...extra }
    if (part.startsWith('**')) out.push(new TextRun({ ...base, text: part.slice(2, -2), bold: true }))
    else if (part.startsWith('`')) out.push(new TextRun({ ...base, text: part.slice(1, -1) }))
    else if (part.startsWith('*')) out.push(new TextRun({ ...base, text: part.slice(1, -1), italics: true }))
    else out.push(new TextRun({ ...base, text: part.replace(/\\/g, '') }))
  }
  return out
}

function para(text, opts = {}) {
  return new Paragraph({ children: runs(text, opts.run), spacing: opts.spacing ?? DOUBLE, alignment: opts.alignment, ...opts.extra })
}

// ![alt](path){w=3.2}  -> centered picture paragraph (width in inches; default: full text width)
function imagePara(md, orient, { keepNext = false, maxIn } = {}) {
  const m = md.match(/^!\[([^\]]*)\]\(([^)]+)\)(?:\{w=([\d.]+)\})?$/)
  if (!m) return null
  const [, alt, path, w] = m
  const { buf, w: pw, h: ph } = readPng(DIR + path)
  const fullIn = WIDTH[orient] / 1440
  const inches = Math.min(Number(w ?? maxIn ?? fullIn), maxIn ?? fullIn)
  const width = Math.round(inches * 96)
  const height = Math.round((width * ph) / pw)
  return new Paragraph({
    alignment: AlignmentType.CENTER,
    keepNext,
    spacing: SINGLE,
    children: [new ImageRun({ type: 'png', data: buf, transformation: { width, height }, altText: { title: alt, description: alt, name: path } })],
  })
}

const border = { style: BorderStyle.SINGLE, size: 4, color: '808080' }
const borders = { top: border, bottom: border, left: border, right: border }

function cellParagraphs(text, size, bold, widthIn) {
  return text.split('<br>').map((part) => {
    const img = part.trim().startsWith('![') ? imagePara(part.trim(), 'portrait', { maxIn: widthIn }) : null
    return img ?? new Paragraph({ children: runs(part.trim(), { size, bold }), spacing: SINGLE })
  })
}

function table(rows, orient, { header = true, size = SIZE, widths: given } = {}) {
  const total = WIDTH[orient]
  const cols = rows[0].length
  let widths = given
  if (!widths) {
    const weight = Array.from({ length: cols }, (_, j) => {
      const len = rows.reduce((a, r) => a + Math.min(70, r[j].replace(/<br>/g, ' ').length), 0) / rows.length
      return Math.max(5, len) ** 0.85
    })
    const sum = weight.reduce((a, b) => a + b, 0)
    widths = weight.map((w) => Math.round((w / sum) * total))
  }
  return new Table({
    width: { size: total, type: WidthType.DXA },
    columnWidths: widths,
    rows: rows.map((cells, r) => new TableRow({
      tableHeader: header && r === 0,
      cantSplit: true,
      children: cells.map((c, i) => new TableCell({
        width: { size: widths[i], type: WidthType.DXA },
        borders,
        margins: { top: 40, bottom: 40, left: 100, right: 100 },
        shading: header && r === 0 ? { fill: 'E7ECF4' } : undefined,
        children: cellParagraphs(c, size, header && r === 0, (widths[i] - 200) / 1440),
      })),
    })),
  })
}

const cells = (line) => line.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'))
const spacers = new Set()
const spacer = () => {
  const p = new Paragraph({ children: [], spacing: { line: 240, after: 120 } })
  spacers.add(p)
  return p
}

// ── parse ──
const lines = readFileSync(SRC, 'utf8').split(/\r?\n/)
const cover = []
const sections = [{ orient: 'portrait', children: [] }]
let cur = sections[0]
let inCover = true
let inRefs = false
let small = false
let col1 = null
let pct = null
let coverLine = 0
let i = 0
const startSection = (orient) => { cur = { orient, children: [] }; sections.push(cur) }

while (i < lines.length) {
  const line = lines[i]
  const t = line.trim()
  if (t === '\\newpage') { inCover = false; i++; continue }
  if (t === '\\landscape') { startSection('landscape'); i++; continue }
  if (t === '\\portrait') { startSection('portrait'); i++; continue }
  if (t === '\\small') { small = true; i++; continue }
  if (t.startsWith('\\widths ')) { pct = t.slice(8).split(',').map(Number); i++; continue }
  if (t.startsWith('\\col1 ')) { col1 = Number(t.slice(6)); i++; continue }
  if (!t) { i++; continue }
  const out = inCover ? cover : cur.children
  const orient = inCover ? 'portrait' : cur.orient

  if (line.startsWith('|')) {
    const block = []
    while (i < lines.length && lines[i].startsWith('|')) block.push(lines[i++])
    const rows = block.filter((l) => !/^\|[\s|:]*-[\s|:-]*\|$/.test(l)).map(cells)
    const headless = rows[0].every((c) => c === '')
    if (headless) {
      // two-column field table: bold left column, no header row
      const data = rows.slice(1).map((r) => [r[0].startsWith('![') ? r[0] : `**${r[0]}**`, ...r.slice(1)])
      out.push(table(data, orient, { header: false, size: small ? 22 : SIZE, widths: pct ? pct.map((x) => Math.round((x / 100) * WIDTH[orient])) : data[0].length === 2 ? [col1 ?? 2200, WIDTH[orient] - (col1 ?? 2200)] : undefined }))
    } else {
      out.push(table(rows, orient, { size: small ? 22 : SIZE, widths: pct ? pct.map((x) => Math.round((x / 100) * WIDTH[orient])) : undefined }))
    }
    small = false
    col1 = null
    pct = null
    out.push(spacer())
    continue
  }

  if (line.startsWith('```')) {
    i++
    const code = []
    while (i < lines.length && !lines[i].startsWith('```')) code.push(lines[i++])
    i++
    code.forEach((l, k) => out.push(new Paragraph({
      spacing: SINGLE,
      keepLines: true,
      keepNext: k < code.length - 1,
      shading: { fill: 'F3F5F9' },
      children: [new TextRun({ font: 'Courier New', size: 20, text: l.length ? l : ' ' })],
    })))
    const gap = new Paragraph({ children: [], spacing: { line: 120, after: 0 } }) // small gap after a code block
    spacers.add(gap)
    out.push(gap)
    continue
  }

  if (t.startsWith('![')) {
    const img = imagePara(t, orient, { keepNext: true })
    out.push(img)
    i++
    continue
  }
  if (/^Figure \d+\./.test(t)) {
    out.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { ...SINGLE, after: 200 }, children: runs(t, { size: 22, italics: false }) }))
    i++
    continue
  }

  if (inCover) {
    const text = t.replace(/\*\*/g, '')
    const first = coverLine === 0
    const second = coverLine === 1
    out.push(new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: first ? 2400 : 120, after: first ? 120 : 240, line: 240 },
      children: [new TextRun({ font: FONT, size: first ? 56 : second ? 36 : SIZE, bold: first || second, text })],
    }))
    coverLine++
    i++
    continue
  }

  if (line.startsWith('> ')) {
    // short single-spaced label (for example above a code block)
    out.push(new Paragraph({ children: runs(line.slice(2)), spacing: { ...SINGLE, before: 60, after: 40 }, keepNext: true }))
  } else if (line.startsWith('### ')) {
    out.push(new Paragraph({ children: runs(line.slice(4), { bold: true }), spacing: DOUBLE, keepNext: true }))
  } else if (line.startsWith('## ')) {
    inRefs = /References/.test(line)
    out.push(new Paragraph({ children: runs(line.slice(3), { bold: true }), spacing: { ...DOUBLE, before: 120 }, keepNext: true }))
  } else if (/^- /.test(line)) {
    out.push(para(line.slice(2), { extra: { numbering: { reference: 'bullets', level: 0 } } }))
  } else if (/^\d+\. /.test(line)) {
    out.push(para(line.replace(/^\d+\. /, ''), { extra: { numbering: { reference: 'numbers', level: 0 } } }))
  } else if (inRefs) {
    out.push(para(line, { extra: { indent: { left: 720, hanging: 720 } } }))
  } else {
    out.push(para(line))
  }
  i++
}

const pageProps = (orient, start) => ({
  page: {
    size: orient === 'landscape'
      ? { width: 11906, height: 16838, orientation: PageOrientation.LANDSCAPE }
      : { width: 11906, height: 16838 },
    margin: { top: 1440, bottom: 1440, left: 1440, right: 1440, header: 720, footer: 720 },
    ...(start ? { pageNumbers: { start } } : {}),
  },
})

const headerFor = (orient) => new Header({
  children: [new Paragraph({
    tabStops: [{ type: TabStopType.RIGHT, position: WIDTH[orient] }],
    children: [
      new TextRun({ font: FONT, size: 20, text: 'Palaba' }),
      new TextRun({ font: FONT, size: 20, children: ['\t', PageNumber.CURRENT] }),
    ],
  })],
})
const footer = () => new Footer({
  children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ font: FONT, size: 20, children: [PageNumber.CURRENT] })] })],
})

// no empty spacer at the very end of a section (it can push a blank page)
for (const s of sections) while (spacers.has(s.children.at(-1))) s.children.pop()
const bodySections = sections.filter((s) => s.children.length)
const doc = new Document({
  numbering: {
    config: [
      { reference: 'bullets', levels: [{ level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 720, hanging: 360 } } } }] },
      { reference: 'numbers', levels: [{ level: 0, format: LevelFormat.DECIMAL, text: '%1.', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 720, hanging: 360 } } } }] },
    ],
  },
  styles: { default: { document: { run: { font: FONT, size: SIZE } } } },
  sections: [
    { properties: pageProps('portrait'), children: cover },
    ...bodySections.map((s, k) => ({
      properties: pageProps(s.orient, k === 0 ? 1 : undefined),
      headers: { default: headerFor(s.orient) },
      footers: { default: footer() },
      children: s.children,
    })),
  ],
})

writeFileSync(OUT, await Packer.toBuffer(doc))
console.log(`Wrote ${OUT}`)
