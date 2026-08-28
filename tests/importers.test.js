import test from 'node:test'
import assert from 'node:assert/strict'
import { createDefaultState } from '../src/lib/model.js'
import { parseCsv } from '../src/lib/csv.js'
import { parseOfx } from '../src/lib/ofx.js'
import {
  commitImport,
  dedupeImport,
  makeImportFingerprint,
  normalizeCsvRows,
  normalizeOfxRows,
  parseImportedDate,
  parseNumberValue,
} from '../src/lib/imports.js'

test('CSV parser handles BOM, quoted commas, escaped quotes, and multiline fields', () => {
  const rows = parseCsv('\uFEFFDate,Description,Amount\r\n2026-08-01,"Store, Inc.",-12.50\r\n2026-08-02,"Line one\nLine ""two""",-8.00\r\n')
  assert.deepEqual(rows[0], ['Date', 'Description', 'Amount'])
  assert.equal(rows[1][1], 'Store, Inc.')
  assert.equal(rows[2][1], 'Line one\nLine "two"')
})

test('number and date normalization support common bank formats', () => {
  assert.equal(parseNumberValue('$1,234.56'), 1234.56)
  assert.equal(parseNumberValue('(45.90)'), -45.9)
  assert.equal(parseNumberValue('1.234,56 EUR'), 1234.56)
  assert.equal(parseNumberValue('12,3'), 12.3)
  assert.equal(parseImportedDate('08/07/2026', 'mdy'), '2026-08-07')
  assert.equal(parseImportedDate('07/08/2026', 'dmy'), '2026-08-07')
})

test('CSV normalization maps signs, categories, and invalid rows', () => {
  const state = createDefaultState(new Date('2026-08-01T00:00:00Z'))
  const result = normalizeCsvRows({
    headers: ['Date', 'Description', 'Amount', 'Category'],
    rows: [
      ['2026-08-01', 'Market', '-25.50', 'Groceries'],
      ['2026-08-02', 'Paycheck', '1500', ''],
      ['bad-date', 'Ignored', '-10', 'Other'],
    ],
  }, {
    dateIndex: 0,
    descriptionIndex: 1,
    amountIndex: 2,
    debitIndex: -1,
    creditIndex: -1,
    categoryIndex: 3,
    typeIndex: -1,
    signMode: 'negative-expense',
    dateOrder: 'auto',
  }, {
    categories: state.categories,
    currency: 'USD',
    activePeriod: '2026-08',
  })

  assert.equal(result.items.length, 2)
  assert.equal(result.items[0].type, 'expense')
  assert.equal(result.items[0].categoryId, 'cat-groceries')
  assert.equal(result.items[0].amountMinor, 2550)
  assert.equal(result.items[1].type, 'income')
  assert.equal(result.skipped.length, 1)
})

test('OFX parser reads FITID and sign, and FITID drives deduplication', () => {
  const text = `OFXHEADER:100\n<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>
    <STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20260805120000<TRNAMT>-42.75<FITID>abc-123<NAME>Market<MEMO>Weekly food</STMTTRN>
    <STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20260806120000<TRNAMT>1500.00<FITID>pay-1<NAME>Salary</STMTTRN>
  </BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`
  const records = parseOfx(text)
  assert.equal(records.length, 2)
  assert.equal(records[0].externalId, 'abc-123')
  assert.equal(records[0].date, '2026-08-05')

  const state = createDefaultState(new Date('2026-08-01T00:00:00Z'))
  const normalized = normalizeOfxRows(records, { categories: state.categories, currency: 'USD' })
  assert.equal(normalized.items[0].type, 'expense')
  assert.equal(normalized.items[1].type, 'income')
  const first = commitImport(state, normalized.items, 'bank.qfx')
  const second = commitImport(state, normalized.items, 'bank.qfx')
  assert.equal(first.added, 2)
  assert.equal(second.added, 0)
  assert.equal(second.duplicates, 2)
})

test('external IDs produce a stable fingerprint independent of display text', () => {
  const first = makeImportFingerprint({
    externalId: 'FIT-100',
    date: '2026-08-01',
    description: 'Original',
    type: 'expense',
    amountMinor: 100,
    categoryId: 'cat-other',
  })
  const second = makeImportFingerprint({
    externalId: 'FIT-100',
    date: '2026-08-02',
    description: 'Changed bank label',
    type: 'expense',
    amountMinor: 200,
    categoryId: 'cat-groceries',
  })
  assert.equal(first, second)

  const result = dedupeImport({ importFingerprints: { [first]: 'txn-1' }, transactions: [] }, [{ importFingerprint: second }])
  assert.equal(result.ready.length, 0)
  assert.equal(result.duplicates.length, 1)
})


test('generated fingerprints stay stable when only category mapping changes', () => {
  const first = makeImportFingerprint({
    date: '2026-08-04',
    description: 'Neighborhood market',
    type: 'expense',
    amountMinor: 2550,
    categoryId: 'cat-groceries',
  })
  const second = makeImportFingerprint({
    date: '2026-08-04',
    description: 'Neighborhood market',
    type: 'expense',
    amountMinor: 2550,
    categoryId: 'cat-other',
  })
  assert.equal(first, second)
})

test('import deduplication recognizes a matching manually entered transaction', () => {
  const state = createDefaultState(new Date('2026-08-01T00:00:00Z'))
  state.transactions.push({
    id: 'manual-1',
    type: 'expense',
    date: '2026-08-04',
    description: 'Neighborhood market',
    amountMinor: 2550,
    categoryId: 'cat-groceries',
    note: '',
    externalId: '',
    importFingerprint: null,
  })
  const item = {
    date: '2026-08-04',
    description: 'Neighborhood market',
    type: 'expense',
    amountMinor: 2550,
    categoryId: 'cat-other',
    externalId: '',
  }
  item.importFingerprint = makeImportFingerprint(item)
  const result = dedupeImport(state, [item])
  assert.equal(result.ready.length, 0)
  assert.equal(result.duplicates.length, 1)
})
