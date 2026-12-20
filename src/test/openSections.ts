import { AdminSectionId, SECTION_KEY_PREFIX } from '../pages/admin/sectionKey'

/**
 * Opens every admin section on this "phone", for tests of what's inside
 * them; the setup clears it after each test. How a section folds is
 * AdminSection.test's.
 */
export function openAllSections() {
  for (const id of Object.values(AdminSectionId))
    localStorage.setItem(SECTION_KEY_PREFIX + id, '1')
}
