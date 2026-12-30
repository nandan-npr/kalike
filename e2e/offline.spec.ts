import { expect, test } from '@playwright/test'

test('the installed app shell opens after the device loses its connection', async ({ page, context }) => {
  await page.goto('/')
  await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) throw new Error('Service workers are not supported')
    await navigator.serviceWorker.ready
  })
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), null, { timeout: 10000 })
  await expect(page.locator('#root')).not.toBeEmpty()
  // The first visit installs the worker; this online reload lets it cache the app modules.
  await page.reload()
  await page.waitForLoadState('networkidle')

  await context.setOffline(true)
  await page.reload()
  await expect(page.locator('#root')).not.toBeEmpty()
  await expect(page.locator('body')).toContainText('KALIKE')
})


test('a student can open a downloaded roadmap and queue progress while offline', async ({ page, context }) => {
  await page.goto('/signup')
  const email = 'offline-' + Date.now() + '@e2e.kalike.test'
  await page.getByLabel('Full name').fill('Offline Learner')
  await page.getByLabel('Email address').fill(email)
  await page.getByLabel('Mobile number').fill('+91 98765 43210')
  await page.getByLabel('College name').fill('Karnataka University')
  await page.getByLabel('Password', { exact: true }).fill('learning-pass-2026')
  await page.getByLabel('Confirm password').fill('learning-pass-2026')
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page).toHaveURL(/\/app\/roadmaps$/)
  await page.evaluate(async () => { await navigator.serviceWorker.ready })
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), null, { timeout: 10000 })
  await page.reload()
  await page.waitForLoadState('networkidle')

  await page.goto('/app/roadmaps/frontend-developer')
  await expect(page.getByRole('heading', { name: 'Frontend Developer' })).toBeVisible()
  await page.getByRole('button', { name: 'Save for offline' }).click()
  await expect(page.getByRole('button', { name: 'Saved offline' })).toBeVisible()

  await context.setOffline(true)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Frontend Developer' })).toBeVisible()
  await expect(page.locator('.offline-status')).toContainText('Offline')

  await page.getByTestId('rf__node-topic:javascript').getByRole('button', { name: 'Open JavaScript' }).click()
  await page.getByLabel('JavaScript progress status').selectOption('completed')
  await expect(page.getByText('1 of 11 completed')).toBeVisible()
  await expect(page.locator('.offline-status')).toContainText('1 change saved')

  await context.setOffline(false)
  await expect(page.locator('.offline-status')).toContainText('Online')
  await expect(page.locator('.offline-status')).not.toContainText('waiting', { timeout: 20_000 })
  await page.reload()
  await page.getByTestId('rf__node-topic:javascript').getByRole('button', { name: 'Open JavaScript' }).click()
  await expect(page.getByLabel('JavaScript progress status')).toHaveValue('completed')
})
