import { topics } from '../content/index.js'
import { getCustomTracksForUser } from './trackGeneratorService.js'

// Each row links a base question to a lesson and a second, low-stakes example.
// The first option is the key in source only. The browser shuffles stable IDs.
const practice = {
  'q-sql-1': [
    'Join cardinality',
    'sql-joins',
    'An order worth $40 has three shipment rows. What does SUM(order_amount) give after joining those rows?',
    '$120',
    '$40',
    '$80',
  ],
  'q-sql-2': [
    'Ranking ties',
    'sql-window',
    'Which rank function gives 1, 2, 2, 3?',
    'DENSE_RANK',
    'RANK',
    'ROW_NUMBER',
  ],
  'q-sql-3': [
    'Latest row per group',
    'sql-window',
    'To number the newest event first for each account, partition by account and order by…',
    'event_time DESC',
    'event_time ASC',
    'account only',
  ],
  'q-sql-4': [
    'Index lookups',
    'sql-perf',
    'Which predicate keeps an indexed timestamp column free of functions?',
    'ts >= start_date AND ts < end_date',
    'DATE(ts) = start_date',
    'YEAR(ts) = 2025',
  ],
  'q-sql-5': [
    'NULL-safe exclusions',
    'sql-set-anti',
    'Which exclusion handles a NULL among the excluded IDs?',
    'Correlated NOT EXISTS',
    'NOT IN with that NULL',
    'An INNER JOIN',
  ],
  'q-sql-6': [
    'Filtering groups',
    'sql-cheatsheet',
    'Which clause keeps only teams with COUNT(*) > 5?',
    'HAVING',
    'WHERE',
    'ORDER BY',
  ],
  'q-sql-7': [
    'Combining rows',
    'sql-set-anti',
    'Which operator keeps duplicate sales across two exports?',
    'UNION ALL',
    'UNION',
    'INTERSECT',
  ],
  'q-stats-1': [
    'P-values',
    'stats-hypothesis',
    'A p-value describes extreme data assuming which model?',
    'The null model',
    'The best fitted alternative',
    'A guaranteed treatment effect',
  ],
  'q-stats-2': [
    'Confounding',
    'stats-causation',
    'Umbrella use and wet roads rise together. Which is a plausible common cause?',
    'Rain',
    'Umbrella color',
    'A larger sample',
  ],
  'q-stats-3': [
    'Stopping rules',
    'stats-phacking',
    'In a fixed-horizon test, what limits false positives from peeking?',
    'Use the planned stopping point',
    'Stop at the first significant day',
    'Restart each morning',
  ],
  'q-stats-4': [
    'Practical impact',
    'stats-power',
    'What should you compare with rollout cost after a statistically significant lift?',
    'Estimated business benefit',
    'Number of chart colors',
    'The assignment ID',
  ],
  'q-stats-5': [
    'Experiment allocation',
    'stats-abtest',
    'A large planned 50/50 test has 8,000 control and 2,000 treatment users. What comes first?',
    'Audit allocation and tracking',
    'Declare a winner',
    'Discard the control group',
  ],
  'q-stats-6': [
    'Multiple testing',
    'stats-phacking',
    'At a 5% false positive rate, how many false positives do 100 true null tests yield on average?',
    '5',
    '50',
    '0',
  ],
  'q-stats-7': [
    'Standard error',
    'stats-sampling',
    'With unchanged variance and independent observations, reducing standard error to one third requires multiplying sample size by…',
    '9',
    '3',
    '6',
  ],
  'q-py-1': [
    'Group transforms',
    'py-groupby',
    'Which pandas operation can repeat the team average on every original row?',
    'groupby().transform("mean")',
    'head(1)',
    'drop_duplicates()',
  ],
  'q-py-2': [
    'Merge cardinality',
    'py-merge-reshape',
    'A single left key has two matches on the right. How many rows result for that key?',
    '2',
    '1',
    '0',
  ],
  'q-py-3': [
    'Time buckets',
    'py-timeseries',
    'Which pandas method groups a date index into calendar weeks?',
    'resample',
    'dropna',
    'transpose',
  ],
  'q-py-4': [
    'Vectorized arithmetic',
    'py-vectorize',
    'How can pandas calculate a price column efficiently?',
    'Multiply the two numeric Series',
    'Iterate with iterrows',
    'Convert each row to a dictionary',
  ],
  'q-py-5': [
    'Numeric conversion',
    'py-clean',
    'What does an invalid string become with numeric conversion and errors="coerce"?',
    'A missing value',
    'Zero',
    'An empty string',
  ],
  'q-py-6': [
    'Safe assignment',
    'py-pandas-core',
    'Which pattern sets a column on selected rows in a single operation?',
    'df.loc[mask, "x"] = 1',
    'df[mask]["x"] = 1',
    'df.copy()["x"] = 1',
  ],
  'q-model-1': [
    'Facts and dimensions',
    'model-star',
    'Which belongs in an order line fact table?',
    'Quantity sold',
    'Customer biography',
    'Region description',
  ],
  'q-model-2': [
    'Table grain',
    'model-star',
    'What does “one row per shipment” define?',
    'Grain',
    'Sort order',
    'Refresh rate',
  ],
  'q-model-3': [
    'Historical dimensions',
    'model-scd',
    'Which change preserves an earlier customer address?',
    'Add a dated version',
    'Overwrite the old value',
    'Delete past rows',
  ],
  'q-model-4': [
    'Snapshot measures',
    'model-measures',
    'Which metric should usually use an end-of-month snapshot rather than a sum of daily snapshots?',
    'Inventory on hand',
    'Units shipped',
    'Orders received',
  ],
  'q-model-5': [
    'Star schemas',
    'model-normalization',
    'Which schema puts descriptive dimensions directly around a central fact table?',
    'Star',
    'Fully normalized snowflake',
    'A single log file',
  ],
  'q-biz-1': [
    'Framing a question',
    'biz-question',
    'What should you clarify before building a dashboard?',
    'The decision it supports',
    'The font size',
    'The SQL editor',
  ],
  'q-biz-2': [
    'Guardrail metrics',
    'biz-kpi',
    'Which guardrail helps detect low-quality signup growth?',
    'Week-four retention',
    'Signup count again',
    'Page title',
  ],
  'q-biz-3': [
    'Executive summaries',
    'biz-story',
    'What should open a one-minute decision brief?',
    'Recommendation and impact',
    'All raw rows',
    'Query syntax',
  ],
  'q-biz-4': [
    'Metric drivers',
    'biz-metric-trees',
    'Revenue equals orders times average basket. What can explain a decline with orders unchanged?',
    'Smaller baskets',
    'Larger baskets',
    'More page views alone',
  ],
  'q-biz-5': [
    'Time trends',
    'biz-charts',
    'Which chart best shows weekly conversions over a year?',
    'Line',
    'Pie',
    'Treemap',
  ],
  'q-xl-1': [
    'Lookup direction',
    'xl-formulas',
    'Which single lookup function can return values from a column left of the key?',
    'XLOOKUP',
    'VLOOKUP',
    'SUM',
  ],
  'q-xl-2': [
    'DAX measures',
    'dax-context',
    'Which calculation is evaluated under the current filter context?',
    'A measure',
    'A stored calculated column',
    'A static CSV value',
  ],
  'q-xl-3': [
    'Filter context',
    'dax-calculate',
    'Which DAX function evaluates a measure with modified filters?',
    'CALCULATE',
    'FORMAT',
    'LEN',
  ],
  'q-xl-4': [
    'Time intelligence',
    'dax-calculate',
    'Which table supports consistent year-to-date calculations?',
    'A complete date table',
    'A list of salespeople',
    'A product catalog',
  ],
  'q-xl-5': [
    'Repeatable cleanup',
    'xl-pivots',
    'Which tool records transformations for each new data refresh?',
    'Power Query',
    'Cell formatting',
    'Print preview',
  ],
  'q-viz-1': [
    'Chart selection',
    'viz-chart-choice',
    'Which chart makes a rise and fall in weekly visits easiest to see?',
    'Line chart',
    'Pie chart',
    'Treemap',
  ],
  'q-viz-2': [
    'Visual precision',
    'viz-preattentive',
    'Which cue works best for comparing close values?',
    'Position on a shared scale',
    'Slice angle',
    'Bubble area',
  ],
  'q-viz-3': [
    'Bar baselines',
    'viz-chart-choice',
    'Bars show 98 and 99 starting at 97. How can you show their relative sizes fairly?',
    'Start bars at zero',
    'Start bars at 98',
    'Change the colors only',
  ],
  'q-viz-4': [
    'Accessible color',
    'viz-color',
    'How can readers distinguish two lines without relying on hue?',
    'Use direct labels and different dash patterns',
    'Use only red and green',
    'Remove the legend and labels',
  ],
  'q-viz-5': [
    'Visual clarity',
    'viz-junk',
    'What would reduce clutter without hiding values?',
    'Remove decorative shadows',
    'Remove axis units',
    'Add a 3D background',
  ],
  'q-git-1': [
    'Branch isolation',
    'git-workflow',
    'Where should you try a change before review?',
    'A feature branch',
    'The production branch directly',
    'A release tag',
  ],
  'q-git-2': [
    'Merge conflicts',
    'git-workflow',
    'Two branches replace the same line differently. What might be needed?',
    'Manual conflict resolution',
    'Deleting the repository',
    'Renaming both authors',
  ],
  'q-git-3': [
    'ELT order',
    'ae-modern-stack',
    'In ELT, when is raw data transformed?',
    'After loading',
    'Before extraction',
    'Before loading',
  ],
  'q-git-4': [
    'Model dependencies',
    'ae-dbt',
    'What helps dbt infer the order of dependent models?',
    'ref()',
    'A chart title',
    'Column spacing',
  ],
  'q-git-5': [
    'Continuous testing',
    'ae-ci',
    'When can a pull request data test catch a broken assumption?',
    'Before merging',
    'Only after deployment',
    'Only when users complain',
  ],
}

// Separate assessment items. Keys are checked against the stated rules in the
// catalog tests. Never include these in public course payloads or prompts.
const checks = {
  'q-viz-1': [
    [
      'A clinic tracks daily wait time for 90 days. Which chart connects consecutive daily observations?',
      ['Histogram', 'Line chart', 'Pie chart'],
      1,
      'A line connects observations in date order.',
    ],
    [
      'A planner wants two continuous traces of weekly demand on a shared time axis. Which chart fits?',
      ['Two lines', 'Two pies', 'A treemap'],
      0,
      'Each line traces one series along the same timeline.',
    ],
  ],
  'q-sql-1': [
    [
      'Sales of $12 and $15 have two and three matching delivery rows respectively. What total follows an uncorrected join?',
      ['$27', '$69', '$54'],
      1,
      'The repeated amounts sum to 12 × 2 + 15 × 3 = 69.',
    ],
    [
      'A $10 order has no shipments. A $20 order has three. What does a LEFT JOIN to shipments give for SUM(order_amount)?',
      ['$60', '$30', '$70'],
      2,
      'The first order remains once and the second appears three times.',
    ],
  ],
  'q-sql-2': [
    [
      'Scores are 100, 100, 80, 75. What DENSE_RANK does 75 receive in descending order?',
      ['4', '2', '3'],
      2,
      'There are three distinct scores, with no gaps in rank.',
    ],
  ],
  'q-sql-3': [
    [
      'Two rows for account 8 have dates March 1 and March 3. With ROW_NUMBER ordered by date descending for that account, which date gets row 1?',
      ['March 3', 'March 1', 'Both dates'],
      0,
      'The later date is first in descending order.',
    ],
  ],
  'q-sql-4': [
    [
      'An indexed column ts contains ISO timestamps. Which lower bound can use an ordinary index range search for April onward?',
      ["date(ts) >= '2025-04-01'", "ts >= '2025-04-01'", "substr(ts,1,10) >= '2025-04-01'"],
      1,
      'A direct comparison uses the indexed values without applying a function.',
    ],
  ],
  'q-sql-5': [
    [
      'For ID 7, the exclusion list contains 2 and NULL. What does 7 NOT IN (2, NULL) evaluate to?',
      ['True', 'False', 'Unknown'],
      2,
      '7 differs from 2, but comparison with NULL is unknown.',
    ],
  ],
  'q-sql-6': [
    [
      'A team has invoice values 12 and 18. How many teams remain after GROUP BY team HAVING SUM(value) > 25?',
      ['0', '1', '2'],
      1,
      'The sum of 30 qualifies the single team.',
    ],
  ],
  'q-sql-7': [
    [
      'A query returning 1, 1 is combined with a query returning 1, 2 using UNION. How many rows remain?',
      ['2', '3', '4'],
      0,
      'Only distinct rows 1 and 2 remain.',
    ],
  ],
  'q-stats-5': [
    [
      'A 50/50 experiment has 12,000 users. With 5,400 assigned to A, how far below its expected count is A?',
      ['1,200', '600', '300'],
      1,
      'The expected count is 6,000. A has 600 fewer users, so investigate allocation and tracking.',
    ],
  ],
  'q-stats-4': [
    [
      'A statistically significant 0.5% lift in $100,000 of annual revenue costs $800 a year. What is the estimated annual net change?',
      ['+$500', '−$300', '+$300'],
      1,
      'The extra $500 falls $300 short of the annual cost.',
    ],
  ],
  'q-stats-7': [
    [
      'An independent sample of 100 has a standard error of 6. What standard error do you expect with 900 observations and the same variance?',
      ['2', '3', '1'],
      0,
      'A ninefold sample increase divides the standard error by three.',
    ],
  ],
  'q-py-1': [
    [
      'A pandas Series has values 5 and 9 in the same group. What value does transform("mean") return for its second row?',
      ['9', '14', '7'],
      2,
      'Transform aligns the mean of 7 to both rows.',
    ],
  ],
  'q-py-3': [
    [
      'A dated series contains 6 on Jan 31, 8 on Feb 1 and 9 on Feb 10. What is the February total after monthly resampling?',
      ['17', '23', '9'],
      0,
      'Both February rows fall into the same month.',
    ],
  ],
  'q-py-4': [
    [
      'Two aligned Series contain [2, 7] and [4, 3]. What does vectorized addition return?',
      ['[9, 7]', '[6, 10]', '[8, 21]'],
      1,
      'Addition pairs values with the same index.',
    ],
  ],
  'q-model-4': [
    [
      'Daily closing stock is 10, 15 and 12 across a three-day period. What is the stock at period end?',
      ['37', '15', '12'],
      2,
      'Closing balances are snapshots. Use the latest balance.',
    ],
  ],
  'q-viz-3': [
    [
      'A bar chart starts at 90 and shows 95 and 100. How many times as tall is the second bar as the first?',
      ['2', '10', '1.05'],
      0,
      'The visible lengths are 10 and 5. Truncation exaggerates a small difference.',
    ],
  ],
  'q-stats-6': [
    [
      'For 80 true null hypotheses tested at 5%, what is the expected number of false positives?',
      ['1', '4', '8'],
      1,
      '80 × 0.05 = 4.',
    ],
  ],
  'q-py-2': [
    [
      'A pandas left merge has three rows with key A on the left and four with key A on the right. How many A rows result?',
      ['4', '7', '12'],
      2,
      'Each left row pairs with all four matches.',
    ],
  ],
  'q-model-2': [
    [
      'A shipment table has one row per shipment. An order has four shipments and two items. How many rows represent this order?',
      ['4', '2', '8'],
      0,
      'The grain is the shipment. Items do not add rows.',
    ],
  ],
  'q-biz-4': [
    [
      'With 500 orders, average order value falls from $20 to $18. What is the revenue change?',
      ['+$1,000', '−$1,000', '−$2'],
      1,
      '500 × (18 − 20) = −1,000.',
    ],
  ],
  'q-xl-1': [
    [
      'A2:A3 holds Red, Blue. B2:B3 holds 4, 7. What does XLOOKUP(7,B2:B3,A2:A3) return?',
      ['Red', '7', 'Blue'],
      2,
      '7 is on the second row of the lookup range. The return range has Blue there.',
    ],
  ],
  'q-git-3': [
    [
      'Which ordering spells out ELT?',
      ['Extract, load, transform', 'Extract, transform, load', 'Transform, extract, load'],
      0,
      'The load step precedes transformation.',
    ],
  ],
}

export const catalog = new Map()
for (const topic of topics) {
  for (const base of topic.quiz) {
    const [skill, lessonId, q, ...options] = practice[base.id]
    const variants = (checks[base.id] || []).map(([q, options, answer, why], i) => ({
      id: base.id + ':check:' + i,
      q,
      options,
      answer,
      why,
      kind: 'check',
    }))
    catalog.set(base.id, {
      base,
      topic: topic.id,
      skill,
      lessonId,
      variants,
      practice: { id: base.id + ':practice', q, options, answer: 0, why: base.why, kind: 'practice' },
    })
  }
}

export async function resolveSkill(id, uid) {
  if (catalog.has(id)) return catalog.get(id)
  if (!uid || !/^custom-\d+-quiz-/.test(id)) return null
  const course = (await getCustomTracksForUser(uid)).find((t) => t.quiz.some((q) => q.id === id))
  const base = course?.quiz.find((q) => q.id === id)
  if (!base || !base.options[base.answer]) return null
  const lesson = course.lessons.find((l) => l.id === base.lessonId)
  return {
    base,
    topic: course.id,
    customId: course.customId,
    skill: lesson?.title || course.title,
    lessonId: lesson?.id,
    variants: [],
  }
}
