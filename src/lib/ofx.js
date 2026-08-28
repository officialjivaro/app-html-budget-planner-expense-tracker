function decodeEntities(value) {
  return String(value || '')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
}

function readTag(block, tag) {
  const expression = new RegExp(`<${tag}[^>]*>\\s*([^<\\r\\n]+)`, 'i')
  return decodeEntities(block.match(expression)?.[1]?.trim() || '')
}

function normalizeOfxDate(value) {
  const digits = String(value || '').match(/^(\d{4})(\d{2})(\d{2})/)
  if (!digits) return ''
  return `${digits[1]}-${digits[2]}-${digits[3]}`
}

export function parseOfx(text) {
  const source = String(text || '')
  const blockPattern = /<STMTTRN\b[^>]*>([\s\S]*?)(?:<\/STMTTRN>|(?=<STMTTRN\b)|(?=<\/BANKTRANLIST>|$))/gi
  const records = []
  let match

  while ((match = blockPattern.exec(source))) {
    const block = match[1]
    const amount = Number(readTag(block, 'TRNAMT'))
    const date = normalizeOfxDate(readTag(block, 'DTPOSTED'))
    if (!Number.isFinite(amount) || !date || amount === 0) continue

    const name = readTag(block, 'NAME')
    const memo = readTag(block, 'MEMO')
    const description = [name, memo].filter(Boolean).filter((value, index, array) => array.indexOf(value) === index).join(' — ')

    records.push({
      date,
      description: description || 'Imported transaction',
      amount,
      externalId: readTag(block, 'FITID') || '',
      transactionType: readTag(block, 'TRNTYPE') || '',
    })
  }

  if (!records.length) throw new Error('No bank transactions were found in this OFX/QFX file.')
  return records
}
