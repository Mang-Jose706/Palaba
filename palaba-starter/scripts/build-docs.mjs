// Builds docs/sia101/01-system-concept.docx from the Markdown file next to it.
// Usage: node scripts/build-docs.mjs
// Handles only the Markdown used in that file: headings, paragraphs, bullet and
// numbered lists, tables, **bold**, *italic*, `code`, and \newpage.

import { readFileSync, writeFileSync } from 'node:fs'
import {
  AlignmentType, Document, LevelFormat, Footer, Header, LineRuleType, Packer, PageNumber, Paragraph,
  Table, TableCell, TableRow, TabStopType, TextRun, WidthType, BorderStyle,
} from 'docx'

const SRC = 'docs/sia101/01-system-concept.md'
const OUT = process.argv[2] ?? 'docs/sia101/01-system-concept.docx'
const FONT = 'Arial'
const SIZE = 24 // 12pt, in half-points
const DOUBLE = { line: 480, lineRule: LineRuleType.AUTO, before: 0, after: 0 }
const SINGLE = { line: 240, lineRule: LineRuleType.AUTO, before: 0, after: 0 }
const CONTENT_WIDTH = 9026 // A4 (11906) minus 1-inch margins, in twips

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

const border = { style: BorderStyle.SINGLE, size: 4, color: '808080' }
const borders = { top: border, bottom: border, left: border, right: border }

function table(rows, { header = true, borderless = false } = {}) {
  const cols = rows[0].length
  const widths = cols === 2 ? [2200, CONTENT_WIDTH - 2200] : Array(cols).fill(Math.floor(CONTENT_WIDTH / cols))
  const noBorder = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }
  return new Table({
    width: { size: CONTENT_WIDTH, type: WidthType.DXA },
    columnWidths: widths,
    rows: rows.map((cells, r) => new TableRow({
      tableHeader: header && r === 0,
      cantSplit: true,
      children: cells.map((c, i) => new TableCell({
        width: { size: widths[i], type: WidthType.DXA },
        borders: borderless ? { top: noBorder, bottom: noBorder, left: noBorder, right: noBorder } : borders,
        margins: { top: 40, bottom: 40, left: 100, right: 100 },
        shading: header && r === 0 && !borderless ? { fill: 'E7ECF4' } : undefined,
        children: [new Paragraph({ children: runs(c, { size: SIZE, bold: header && r === 0 && !borderless }), spacing: SINGLE })],
      })),
    })),
  })
}

const cells = (line) => line.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim())

const lines = readFileSync(SRC, 'utf8').split(/\r?\n/)
const cover = []
const body = []
let target = cover
let inRefs = false
let i = 0
while (i < lines.length) {
  const line = lines[i]
  if (line.trim() === '\\newpage') { target = body; i++; continue }
  if (!line.trim()) { i++; continue }

  if (line.startsWith('|')) {
    const block = []
    while (i < lines.length && lines[i].startsWith('|')) block.push(lines[i++])
    const rows = block.filter((l) => !/^\|[\s|:-]+\|$/.test(l)).map(cells)
    const emptyHeader = rows[0].every((c) => c === '')
    const data = emptyHeader ? rows.slice(1) : rows
    if (target === cover) {
      // cover info table: bold left column, no header row
      target.push(table(data.map((r) => [`**${r[0]}**`, r[1]]), { header: false }))
    } else {
      target.push(table(data))
      target.push(new Paragraph({ children: [], spacing: { line: 240, after: 120 } }))
    }
    continue
  }

  if (target === cover) {
    const t = line.replace(/\*\*/g, '')
    const big = t === 'PALABA'
    target.push(new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: big ? 2400 : 120, after: big ? 120 : 240, line: 240 },
      children: [new TextRun({ font: FONT, size: big ? 56 : t === 'System Concept Document' ? 36 : SIZE, bold: big || t === 'System Concept Document', text: t })],
    }))
    i++
    continue
  }

  if (line.startsWith('## ')) {
    inRefs = /References/.test(line)
    target.push(new Paragraph({ children: runs(line.slice(3), { bold: true }), spacing: { ...DOUBLE, before: 120 }, keepNext: true }))
  } else if (/^- /.test(line)) {
    target.push(para(line.slice(2), { extra: { numbering: { reference: 'bullets', level: 0 } } }))
  } else if (/^\d+\. /.test(line)) {
    target.push(para(line.replace(/^\d+\. /, ''), { extra: { numbering: { reference: 'numbers', level: 0 } } }))
  } else if (inRefs) {
    target.push(para(line, { extra: { indent: { left: 720, hanging: 720 } } }))
  } else {
    target.push(para(line))
  }
  i++
}

const page = {
  size: { width: 11906, height: 16838 }, // A4
  margin: { top: 1440, bottom: 1440, left: 1440, right: 1440, header: 720, footer: 720 },
}

const doc = new Document({
  numbering: {
    config: [
      { reference: 'bullets', levels: [{ level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 720, hanging: 360 } } } }] },
      { reference: 'numbers', levels: [{ level: 0, format: LevelFormat.DECIMAL, text: '%1.', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 720, hanging: 360 } } } }] },
    ],
  },
  styles: { default: { document: { run: { font: FONT, size: SIZE } } } },
  sections: [
    { properties: { page }, children: cover },
    {
      properties: { page: { ...page, pageNumbers: { start: 1 } } },
      headers: {
        default: new Header({
          children: [new Paragraph({
            tabStops: [{ type: TabStopType.RIGHT, position: CONTENT_WIDTH }],
            children: [
              new TextRun({ font: FONT, size: 20, text: 'Palaba' }),
              new TextRun({ font: FONT, size: 20, children: ['\t', PageNumber.CURRENT] }),
            ],
          })],
        }),
      },
      footers: {
        default: new Footer({
          children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ font: FONT, size: 20, children: [PageNumber.CURRENT] })] })],
        }),
      },
      children: body,
    },
  ],
})

writeFileSync(OUT, await Packer.toBuffer(doc))
console.log(`Wrote ${OUT}`)
