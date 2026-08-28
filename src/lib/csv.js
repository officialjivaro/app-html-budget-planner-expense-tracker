export function stripBom(value) {
  return String(value || '').replace(/^\uFEFF/, '')
}

function countDelimiter(line, delimiter) {
  let count = 0
  let quoted = false
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index]
    if (character === '"') {
      if (quoted && line[index + 1] === '"') index += 1
      else quoted = !quoted
    } else if (!quoted && character === delimiter) {
      count += 1
    }
  }
  return count
}

export function detectDelimiter(text) {
  const firstLine = stripBom(text).split(/\r?\n/, 1)[0] || ''
  const candidates = [',', ';', '\t']
  return candidates
    .map((delimiter) => ({ delimiter, count: countDelimiter(firstLine, delimiter) }))
    .sort((a, b) => b.count - a.count)[0]?.delimiter || ','
}

export function parseCsv(text, delimiter = detectDelimiter(text)) {
  const source = stripBom(text)
  const rows = []
  let row = []
  let field = ''
  let quoted = false

  for (let index = 0; index < source.length; index += 1) {
    const character = source[index]

    if (quoted) {
      if (character === '"') {
        if (source[index + 1] === '"') {
          field += '"'
          index += 1
        } else {
          quoted = false
        }
      } else {
        field += character
      }
      continue
    }

    if (character === '"') {
      quoted = true
    } else if (character === delimiter) {
      row.push(field)
      field = ''
    } else if (character === '\n' || character === '\r') {
      if (character === '\r' && source[index + 1] === '\n') index += 1
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else {
      field += character
    }
  }

  if (quoted) throw new Error('The CSV contains an unclosed quoted field.')
  if (field || row.length) {
    row.push(field)
    rows.push(row)
  }

  while (rows.length && rows.at(-1).every((value) => !String(value).trim())) rows.pop()
  if (!rows.length) throw new Error('The CSV does not contain any rows.')

  const width = Math.max(...rows.map((item) => item.length))
  return rows.map((item) => Array.from({ length: width }, (_, index) => item[index] ?? ''))
}

export function escapeCsvValue(value) {
  const text = String(value ?? '')
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

export function rowsToCsv(headers, rows) {
  const lines = [headers.map(escapeCsvValue).join(',')]
  rows.forEach((row) => lines.push(row.map(escapeCsvValue).join(',')))
  return `\uFEFF${lines.join('\r\n')}\r\n`
}

export function headersSignature(headers) {
  return headers.map((header) => String(header || '').trim().toLowerCase()).join('|')
}

export function guessCsvMapping(headers) {
  const normalized = headers.map((header) => String(header || '').trim().toLowerCase())
  const find = (...terms) => normalized.findIndex((header) => terms.some((term) => header.includes(term)))

  return {
    dateIndex: find('date', 'posted', 'transaction date', 'dtposted'),
    descriptionIndex: find('description', 'memo', 'merchant', 'payee', 'name', 'detail'),
    amountIndex: find('amount', 'value', 'trnamt', 'amt'),
    debitIndex: find('debit', 'withdrawal', 'money out'),
    creditIndex: find('credit', 'deposit', 'money in'),
    categoryIndex: find('category', 'classification'),
    typeIndex: find('transaction type', 'type', 'debit/credit'),
    signMode: 'negative-expense',
    dateOrder: 'auto',
  }
}
