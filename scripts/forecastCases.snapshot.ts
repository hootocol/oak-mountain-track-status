import { readFileSync, writeFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { answersOf, forecastReport } from './forecastCases'
import { stagedTestChanges, testsReport } from './testChanges'

// Run by the forecast-change workflow (`npx vitest run --config
// scripts/forecastCases.config.ts`): CASES_OUT is where the answers go;
// with CASES_BEFORE and CASES_REPORT, the answers before the change are read
// and what moved is written for the operator; with TESTS_REPORT, so are the
// tests the change (staged, against HEAD) edited or took away.
it("keeps the forecast's answers on the fixed weather", () => {
  const { CASES_OUT, CASES_BEFORE, CASES_REPORT, TESTS_REPORT } = process.env
  expect(CASES_OUT, 'CASES_OUT').toBeTruthy()
  const answers = answersOf()
  writeFileSync(String(CASES_OUT), JSON.stringify(answers))
  if (CASES_BEFORE && CASES_REPORT) {
    const before = JSON.parse(readFileSync(CASES_BEFORE, 'utf8'))
    writeFileSync(CASES_REPORT, forecastReport(before, answers))
  }
  if (TESTS_REPORT)
    writeFileSync(TESTS_REPORT, testsReport(stagedTestChanges(process.cwd())))
})
