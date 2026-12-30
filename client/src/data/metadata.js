const pages = {
  '/': [
    'My journey',
    'Plan your next analytics lesson and practice SQL, Python, statistics and business intelligence with a personal learning plan.',
  ],
  '/courses': [
    'Courses',
    'Browse hands-on data analytics courses, from SQL and Python to visualization and business storytelling.',
  ],
  '/reference': ['Quick reference', 'Find examples and quick reminders for common analytics tasks.'],
  '/privacy': [
    'Privacy',
    'How the academy handles account information, learning progress, code and AI requests.',
  ],
  '/terms': ['Terms of use', 'Guidelines for using academy lessons, exercises and AI features.'],
  '/cookies': ['Cookies and storage', 'Manage optional study counts and learn what this browser stores.'],
  '/login': ['Sign in', 'Access your learning plan or create an academy account.', true],
  '/dashboard': ['Progress', 'View your saved achievements and learning activity.', true],
  '/settings': ['Settings', 'Manage your study plan and account preferences.', true],
  '/review': ['Review', 'Practice skills that are ready for another review.', true],
  '/search': ['Search', 'Search the academy for lessons and practice activities.', true],
}
export const staticRoutes = Object.keys(pages)
export function metadata(path, topics) {
  const course = topics.find((t) => !t.customId && '/topic/' + t.id === path)
  const custom = /^\/topic\/custom-\d+$/.test(path)
  const [name, description, privatePage] = Object.hasOwn(pages, path)
    ? pages[path]
    : custom
      ? ['Personal course', 'Open a course saved to your account.', true]
      : course
        ? [course.title, course.blurb]
        : ['Page not found', 'Return to your learning plan or browse available courses.', true]
  return { title: name + ' | Data Analytics Academy', description, privatePage: !!privatePage }
}
