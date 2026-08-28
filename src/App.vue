<script setup>
import { computed, nextTick, reactive, ref } from 'vue'
import AppHeader from './components/AppHeader.vue'
import WorkspaceNav from './components/WorkspaceNav.vue'
import MonthToolbar from './components/MonthToolbar.vue'
import DashboardOverview from './components/DashboardOverview.vue'
import BudgetCategories from './components/BudgetCategories.vue'
import TransactionLedger from './components/TransactionLedger.vue'
import RecurringItems from './components/RecurringItems.vue'
import SavingsGoals from './components/SavingsGoals.vue'
import BudgetCharts from './components/BudgetCharts.vue'
import ReportsPanel from './components/ReportsPanel.vue'
import ImportDialog from './components/ImportDialog.vue'
import CategoryManagerDialog from './components/CategoryManagerDialog.vue'
import DataManagerDialog from './components/DataManagerDialog.vue'
import ConfirmDialog from './components/ConfirmDialog.vue'
import { useBudgetPlanner } from './composables/useBudgetPlanner.js'
import { dateForPeriod } from './lib/model.js'
import {
  downloadBackup,
  downloadCategorySummaryCsv,
  downloadTransactionsCsv,
} from './lib/exports.js'

const planner = useBudgetPlanner()
const activeView = ref('overview')
const transactionLedger = ref(null)
const importOpen = ref(false)
const categoriesOpen = ref(false)
const dataOpen = ref(false)
const confirmState = reactive({
  open: false,
  title: '',
  message: '',
  confirmLabel: 'Confirm',
  danger: false,
  action: null,
})

const defaultTransactionDate = computed(() => dateForPeriod(planner.activePeriod.value))

function askForConfirmation({ title, message, confirmLabel = 'Confirm', danger = false }, action) {
  confirmState.title = title
  confirmState.message = message
  confirmState.confirmLabel = confirmLabel
  confirmState.danger = danger
  confirmState.action = action
  confirmState.open = true
}

function cancelConfirmation() {
  confirmState.open = false
  confirmState.action = null
}

function confirmAction() {
  const action = confirmState.action
  confirmState.open = false
  confirmState.action = null
  action?.()
}

function changeCurrency(currency) {
  if (currency === planner.currency.value) return
  if (!planner.hasFinancialData.value) {
    planner.setCurrency(currency)
    return
  }
  askForConfirmation({
    title: 'Change the display currency?',
    message: 'Existing numbers will be reformatted in the new currency. The app does not convert values using exchange rates.',
    confirmLabel: 'Change currency',
  }, () => {
    planner.setCurrency(currency)
    planner.setNotice(`Currency display changed to ${currency}. Existing values were not converted.`)
  })
}

function performCopyPrevious() {
  const source = planner.copyPreviousMonth()
  planner.setNotice(`Copied the plan and eligible rollover balances from ${source}. Actual transactions were not copied.`)
}

function copyPrevious() {
  const month = planner.activeMonth.value
  const hasPlan = month.plannedIncomeMinor > 0 || Object.values(month.budgets).some((budget) => budget.plannedMinor > 0 || budget.rolloverMinor !== 0)
  if (!hasPlan) {
    performCopyPrevious()
    return
  }
  askForConfirmation({
    title: 'Replace this month’s plan?',
    message: 'Planned income and category budgets for the active month will be replaced with the previous month’s plan. Existing transactions will stay unchanged.',
    confirmLabel: 'Copy previous plan',
  }, performCopyPrevious)
}

function generateRecurring() {
  const result = planner.generateRecurring()
  planner.setNotice(result.count
    ? `Added ${result.count} recurring ${result.count === 1 ? 'transaction' : 'transactions'} to the active month.`
    : 'No missing recurring entries were found for the active month.')
}

async function openTransactionEditor() {
  activeView.value = 'transactions'
  await nextTick()
  transactionLedger.value?.openNew()
}

function addTransaction(input) {
  try {
    planner.addTransaction(input)
    planner.setNotice('Transaction added.')
  } catch (error) {
    planner.setNotice(error.message)
  }
}

function updateTransaction(id, input) {
  try {
    planner.updateTransaction(id, input)
    planner.setNotice('Transaction updated.')
  } catch (error) {
    planner.setNotice(error.message)
  }
}

function deleteTransaction(id) {
  const transaction = planner.state.transactions.find((item) => item.id === id)
  askForConfirmation({
    title: 'Delete this transaction?',
    message: transaction ? `“${transaction.description}” will be removed from the ledger and all reports.` : 'This transaction will be removed.',
    confirmLabel: 'Delete transaction',
    danger: true,
  }, () => {
    planner.deleteTransaction(id)
    planner.setNotice('Transaction deleted.')
  })
}

function saveCategories(categories) {
  planner.replaceCategories(categories)
  categoriesOpen.value = false
  planner.setNotice('Category settings saved.')
}

function addRecurring(input) {
  try {
    planner.addRecurringItem(input)
    planner.setNotice('Recurring item added.')
  } catch (error) {
    planner.setNotice(error.message)
  }
}

function updateRecurring(id, input) {
  try {
    planner.updateRecurringItem(id, input)
    planner.setNotice('Recurring item updated.')
  } catch (error) {
    planner.setNotice(error.message)
  }
}

function deleteRecurring(id) {
  const item = planner.state.recurringItems.find((entry) => entry.id === id)
  askForConfirmation({
    title: 'Delete this recurring template?',
    message: item ? `“${item.description}” will stop generating future entries. Existing transactions will remain.` : 'This recurring template will be deleted.',
    confirmLabel: 'Delete template',
    danger: true,
  }, () => {
    planner.deleteRecurringItem(id)
    planner.setNotice('Recurring template deleted.')
  })
}

function addGoal(input) {
  try {
    planner.addSavingsGoal(input)
    planner.setNotice('Savings goal added.')
  } catch (error) {
    planner.setNotice(error.message)
  }
}

function updateGoal(id, input) {
  try {
    planner.updateSavingsGoal(id, input)
    planner.setNotice('Savings goal updated.')
  } catch (error) {
    planner.setNotice(error.message)
  }
}

function deleteGoal(id) {
  const goal = planner.state.savingsGoals.find((item) => item.id === id)
  askForConfirmation({
    title: 'Delete this savings goal?',
    message: goal ? `“${goal.name}” and its recorded progress will be removed.` : 'This savings goal will be removed.',
    confirmLabel: 'Delete goal',
    danger: true,
  }, () => {
    planner.deleteSavingsGoal(id)
    planner.setNotice('Savings goal deleted.')
  })
}

function handleImport(payload) {
  const result = planner.importTransactions(payload.items, payload)
  importOpen.value = false
  planner.setNotice(
    `Imported ${result.added} new ${result.added === 1 ? 'transaction' : 'transactions'}`
    + (result.duplicates ? ` and skipped ${result.duplicates} duplicates.` : '.'),
  )
}

function exportBackup() {
  downloadBackup(planner.state)
  planner.setNotice('Full JSON backup downloaded.')
}

function exportTransactions() {
  downloadTransactionsCsv(planner.state, planner.activePeriod.value)
  planner.setNotice('Transaction CSV downloaded.')
}

function exportCategories() {
  downloadCategorySummaryCsv(planner.state, planner.activePeriod.value)
  planner.setNotice('Category summary CSV downloaded.')
}

function applyRestore({ data, mode, filename }) {
  const perform = () => {
    planner.restoreState(data, mode)
    dataOpen.value = false
    planner.setNotice(`${mode === 'merge' ? 'Merged' : 'Restored'} backup${filename ? ` from ${filename}` : ''}.`)
  }

  if (mode === 'replace') {
    askForConfirmation({
      title: 'Replace all current data?',
      message: 'The selected backup will replace every current month, transaction, recurring item, goal, and setting in this browser.',
      confirmLabel: 'Replace data',
      danger: true,
    }, perform)
  } else {
    perform()
  }
}

function undoLastImport() {
  askForConfirmation({
    title: 'Remove the last import?',
    message: 'Only transactions added by the most recent import batch will be removed. Other transactions will remain.',
    confirmLabel: 'Remove import',
    danger: true,
  }, () => {
    const count = planner.undoLastImport()
    planner.setNotice(`Removed ${count} imported ${count === 1 ? 'transaction' : 'transactions'}.`)
  })
}

function printReport() {
  window.print()
}

function clearAllData() {
  askForConfirmation({
    title: 'Clear all local budget data?',
    message: 'Every month, budget, transaction, recurring item, savings goal, and import mapping in this browser will be permanently removed. Export a JSON backup first if you may need it later.',
    confirmLabel: 'Clear all data',
    danger: true,
  }, () => {
    planner.clearAllData()
    dataOpen.value = false
    activeView.value = 'overview'
    planner.setNotice('All local data was cleared.')
  })
}
</script>

<template>
  <!-- Application | Single-page private budgeting workspace -->
  <div class="app-frame">
    <AppHeader />

    <main class="app-shell">
      <section class="intro-section" aria-labelledby="page-title">
        <div class="intro-section__copy">
          <p class="eyebrow">Private monthly money planning</p>
          <h1 id="page-title">Budget Planner &amp; Expense Tracker</h1>
          <p class="lede">
            Plan where income should go, record what actually happened, and keep recurring costs and savings goals in one clear monthly workspace.
          </p>
        </div>
        <aside class="intro-section__note" aria-label="Data privacy">
          <strong>Your financial records stay in this browser.</strong>
          <p>No account, cloud sync, bank connection, or server upload is used. Export a JSON backup whenever you need a portable copy.</p>
        </aside>
      </section>

      <MonthToolbar
        :period="planner.activePeriod.value"
        :currency="planner.currency.value"
        :planned-income-minor="planner.activeMonth.value.plannedIncomeMinor"
        :save-status="planner.saveStatus.value"
        :recurring-count="planner.recurringPreview.value.length"
        @previous="planner.movePeriod(-1)"
        @next="planner.movePeriod(1)"
        @update-period="planner.setActivePeriod"
        @update-currency="changeCurrency"
        @update-income="planner.setPlannedIncome"
        @copy-previous="copyPrevious"
        @generate-recurring="generateRecurring"
        @open-import="importOpen = true"
        @open-data="dataOpen = true"
      />

      <WorkspaceNav v-model="activeView" />

      <div v-if="planner.notice.value" class="notice" role="status" aria-live="polite">
        <span>{{ planner.notice.value }}</span>
        <button class="icon-button" type="button" aria-label="Dismiss message" @click="planner.clearNotice">×</button>
      </div>

      <DashboardOverview
        v-if="activeView === 'overview'"
        :summary="planner.monthSummary.value"
        :categories="planner.categorySummaries.value"
        :recent-transactions="planner.recentTransactions.value"
        :all-categories="planner.orderedCategories.value"
        :goals="planner.goalSummaries.value"
        :currency="planner.currency.value"
        @navigate="activeView = $event"
      />

      <BudgetCharts
        v-if="activeView === 'overview'"
        :category-summaries="planner.categorySummaries.value"
        :trend="planner.trend.value"
        :currency="planner.currency.value"
      />

      <BudgetCategories
        v-if="activeView === 'budget'"
        :categories="planner.categorySummaries.value"
        :currency="planner.currency.value"
        @set-budget="planner.setCategoryBudget"
        @manage-categories="categoriesOpen = true"
        @add-transaction="openTransactionEditor"
      />

      <TransactionLedger
        v-if="activeView === 'transactions'"
        ref="transactionLedger"
        :transactions="planner.currentTransactions.value"
        :categories="planner.orderedCategories.value"
        :currency="planner.currency.value"
        :period="planner.activePeriod.value"
        :default-date="defaultTransactionDate"
        @add="addTransaction"
        @update="updateTransaction"
        @duplicate="planner.duplicateTransaction"
        @delete="deleteTransaction"
      />

      <section v-if="activeView === 'planning'" class="planning-grid" aria-label="Recurring items and savings goals">
        <RecurringItems
          :items="planner.state.recurringItems"
          :preview="planner.recurringPreview.value"
          :categories="planner.orderedCategories.value"
          :currency="planner.currency.value"
          :default-date="defaultTransactionDate"
          @add="addRecurring"
          @update="updateRecurring"
          @toggle="planner.toggleRecurringItem"
          @delete="deleteRecurring"
          @generate="generateRecurring"
        />
        <SavingsGoals
          :goals="planner.goalSummaries.value"
          :currency="planner.currency.value"
          @add="addGoal"
          @update="updateGoal"
          @contribute="planner.addGoalContribution"
          @delete="deleteGoal"
        />
      </section>

      <ReportsPanel
        v-if="activeView === 'reports'"
        :trend="planner.trend.value"
        :category-summaries="planner.categorySummaries.value"
        :summary="planner.monthSummary.value"
        :currency="planner.currency.value"
        @export-transactions="exportTransactions"
        @export-categories="exportCategories"
        @print="printReport"
      />

      <footer class="app-disclaimer">
        <h2>Private planning, not financial advice</h2>
        <p>
          This app organizes values you enter and produces deterministic summaries. It does not verify bank records, convert currencies, predict income, or provide financial, tax, legal, or investment advice.
        </p>
      </footer>
    </main>

    <ImportDialog
      :open="importOpen"
      :categories="planner.activeCategories.value"
      :currency="planner.currency.value"
      :active-period="planner.activePeriod.value"
      :mapping-profiles="planner.state.mappingProfiles"
      :existing-transactions="planner.state.transactions"
      :import-fingerprints="planner.state.importFingerprints"
      @import="handleImport"
      @close="importOpen = false"
    />

    <CategoryManagerDialog
      :open="categoriesOpen"
      :categories="planner.orderedCategories.value"
      :currency="planner.currency.value"
      @save="saveCategories"
      @close="categoriesOpen = false"
    />

    <DataManagerDialog
      :open="dataOpen"
      :state="planner.state"
      :period="planner.activePeriod.value"
      @close="dataOpen = false"
      @export-backup="exportBackup"
      @export-transactions="exportTransactions"
      @export-categories="exportCategories"
      @restore="applyRestore"
      @undo-import="undoLastImport"
      @clear-data="clearAllData"
    />

    <ConfirmDialog
      :open="confirmState.open"
      :title="confirmState.title"
      :message="confirmState.message"
      :confirm-label="confirmState.confirmLabel"
      :danger="confirmState.danger"
      @confirm="confirmAction"
      @cancel="cancelConfirmation"
    />
  </div>
</template>
