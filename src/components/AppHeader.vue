<template>
  <!-- App navigation | Matches the Nortune reference app with app identity on the left and site links on the right -->
  <header class="app-header">
    <div class="app-header__inner">
      <a class="app-header__identity" href="/" aria-label="Budget Planner and Expense Tracker home">
        <span class="app-header__mark" aria-hidden="true">N</span>
        <span class="app-header__copy">
          <span class="app-header__name">Budget Planner &amp; Expense Tracker</span>
          <span class="app-header__attribution">A Nortune app</span>
        </span>
      </a>

      <nav class="app-header__links" aria-label="App navigation">
        <a href="/">Home</a>
        <a href="/apps/">Apps</a>
      </nav>
    </div>
  </header>
</template>
