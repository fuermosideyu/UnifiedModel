import { expect, test } from '@playwright/test'

test('Explorer renders Chinese object and property labels while retaining stable identifiers', async ({ page }) => {
  const elements = [
    {
      kind: 'entity_set', domain: 'non_problem', name: 'non_problem.issue',
      spec: {
        display_name: { zh_cn: '问题单', en_us: 'Issue' },
        fields: [
          { name: 'ticket_number', type: 'string', display_name: { zh_cn: '单号', en_us: 'Ticket number' } },
          { name: 'circulation_record', type: 'string', display_name: '流转记录' },
          { name: 'issue_conclusion', type: 'string', display_name: { zh_cn: '问题结论' } },
        ],
      },
    },
    {
      kind: 'entity_set', domain: 'non_problem', name: 'non_problem.case',
      spec: { display_name: '历史案例', fields: [{ name: 'case_id', type: 'string', display_name: { zh_cn: '案例编号' } }] },
    },
    { kind: 'entity_set', domain: 'legacy', name: 'legacy.object', spec: { fields: [{ name: 'legacy_id', type: 'string' }] } },
  ]
  await page.route('**/healthz', route => route.fulfill({ json: { status: 'ok', graphstore: { provider: 'memory', status: 'ok' } } }))
  await page.route('**/api/v1/workspaces/non-problem-analysis', route => route.fulfill({
    json: { id: 'non-problem-analysis', name: '非问题分析', config: { domain_display_names: { non_problem: '问题分析' } }, paths: { root: '/tmp/non-problem-analysis' }, status: 'active', resource_version: 1 },
  }))
  await page.route('**/api/v1/query/non-problem-analysis/execute', route => route.fulfill({
    json: { columns: ['kind', 'domain', 'name', 'spec'], rows: elements, page: { limit: 2000 } },
  }))

  await page.goto('/workspaces/non-problem-analysis/umodel')
  const issue = page.locator('.react-flow__node').filter({ has: page.locator('.ume-node-title', { hasText: /^问题单$/ }) })
  await expect(issue).toBeVisible()
  await expect(issue.locator('.ume-node-tags')).toContainText('单号')
  await expect(issue.locator('.ume-node-tags')).toContainText('流转记录')
  await expect(issue.locator('.ume-node-tags')).toContainText('问题结论')
  await expect(issue.locator('.ume-node-tags')).not.toContainText('ticket_number')
  await expect(issue).toHaveAttribute('data-id', 'non_problem/non_problem.issue/entity_set')
  await expect(page.locator('.ume-node-title', { hasText: /^历史案例$/ })).toBeVisible()
  await expect(page.locator('.ume-node-title', { hasText: /^legacy.object$/ })).toBeVisible()
  await expect(page.locator('.ume-node-tags', { hasText: 'legacy_id' })).toBeVisible()

  const domain = page.locator('.ume-sidebar').getByRole('button', { name: /问题分析/ })
  await expect(domain).toBeVisible()
  await expect(page.locator('.ume-sidebar').getByRole('button', { name: /legacy/ })).toBeVisible()
  await domain.click()
  await expect(page.locator('.react-flow__node')).toHaveCount(2)
  await expect(page.locator('.ume-filter-bar')).toContainText('问题分析')
  await expect(page.locator('.ume-filter-bar')).not.toContainText('non_problem')
  await page.locator('.ume-search-wrap input').focus()
  const searchDomain = page.locator('.ume-search-domain-chip').filter({ hasText: '问题分析' })
  await expect(searchDomain).toBeVisible()
  await searchDomain.click()
  await expect(page.locator('.react-flow__node')).toHaveCount(3)
})
