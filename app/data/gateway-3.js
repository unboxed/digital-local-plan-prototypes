// Prepare for Gateway 3 (Make your plan > Gateways > Gateway 3 process): the tasks an authority
// works through before it submits the plan at Gateway 3, in the task list pattern of Getting
// ready (overview cards and a sidebar with status icons).
//
// Two stages, chosen from the Gateway 3 process page and kept in session data as the plain string
// `gateway3Stage`: "preparing" (Gateway 3 not yet complete, so the assessor's report is locked)
// and "complete" (everything done, and the report can be viewed). Statuses are fixed per stage,
// except the statement of compliance's, which routes.js derives from the statement itself.
// Everything here is invented for the prototype.

const { TEAM } = require('./project-management.js')

const STAGES = {
  preparing: 'Preparing for Gateway 3',
  complete: 'Gateway 3 complete'
}

// `slug` is the task's page under /plan/make/gateways/gateway-3/prepare. `statuses` gives the
// status in each stage; the statement of compliance has none, as it's derived.
const TASKS = [
  {
    slug: 'statement-of-compliance',
    title: 'Complete statement of compliance',
    description: 'Show how the plan meets each requirement prescribed for Gateway 3 by regulation 32, with the evidence for each.',
    assignees: [TEAM.dd, TEAM.sm]
  },
  {
    slug: 'political-approval',
    title: 'Get political approval for examination',
    description: 'Take the proposed plan to committee or full council for approval to submit it for examination.',
    assignees: [TEAM.rk],
    statuses: { preparing: 'Not started', complete: 'Completed' }
  },
  {
    slug: 'additional-information',
    title: 'Review additional information',
    description: 'Review the summaries submitted with the plan at Gateway 3, and send each for review.',
    assignees: [TEAM.jo, TEAM.dd],
    statuses: { preparing: 'In progress', complete: 'Completed' }
  },
  {
    slug: 'programme-officer',
    title: 'Appoint a programme officer',
    description: 'Appoint the independent programme officer who will run the examination’s programme and be the contact for participants.',
    assignees: [TEAM.sm],
    statuses: { preparing: 'Completed', complete: 'Completed' }
  },
  {
    slug: 'hearings',
    title: 'Preparation for hearings',
    description: 'Get ready for the examination hearings: the venue, the participants and the evidence the inspector may ask for.',
    assignees: [TEAM.dd, TEAM.rk],
    statuses: { preparing: 'Not started', complete: 'Completed' }
  },
  {
    slug: 'assessors-report',
    title: 'View assessor’s report',
    description: 'Read the assessor’s report on whether the plan has met the Gateway 3 requirements.',
    assignees: [TEAM.dd],
    statuses: { preparing: 'Cannot start', complete: 'Not started' },
    lockedReason: 'You can view the assessor’s report once Gateway 3 is complete.'
  }
]

// The upcoming meetings a plan could go to for approval to submit it for examination, offered on
// Get political approval for examination. Invented dates, after the prototype's today; the
// committees are the City's own, as in Getting ready (COMMITTEES in project-management.js).
const MEETINGS = [
  { id: 'pt-2026-12', name: 'Planning and Transportation Committee', date: '2026-12-15' },
  { id: 'pr-2027-01', name: 'Policy and Resources Committee', date: '2027-01-14' },
  { id: 'ccc-2027-01', name: 'Court of Common Council', date: '2027-01-21' },
  { id: 'pt-2027-01', name: 'Planning and Transportation Committee', date: '2027-01-26' },
  { id: 'pr-2027-02', name: 'Policy and Resources Committee', date: '2027-02-11' },
  { id: 'ccc-2027-03', name: 'Court of Common Council', date: '2027-03-04' }
]

// Review additional information: two summaries prepared for submission at Gateway 3, each sent for
// review (`gateway3Reviews` in session data) as Publish plan versions sends a version for
// publishing approval. The content is invented for the prototype. Requirement refs are regulation
// 32's (statement-of-compliance.js); policy refs are City Plan 2040's (policies.js).
const DOCUMENTS = [
  {
    id: 'representations',
    title: 'View summary of representations in relation to requirements',
    name: 'Summary of representations in relation to requirements',
    description: 'What respondents to the consultation on the proposed local plan said about whether it meets the Gateway 3 requirements of regulation 32, and how the authority has responded.',
    intro: 'The consultation on the proposed local plan ran from 19 January to 16 March 2026 and received 214 representations. Of these, 38 raised matters that relate to the requirements prescribed for Gateway 3 by regulation 32. They are summarised below by requirement.',
    columns: ['Requirement', 'Representations', 'Main issues raised', 'Authority’s response'],
    rows: [
      ['Regulation 32(a)', '9', 'The housing figure in Policy S3 is too low for the City’s need; the timetable for the City Cluster’s office growth is unclear.', 'Policy S3 meets the need assessed in the Strategic Housing Market Assessment. Phasing of office growth is set out in Policy S4.'],
      ['Regulation 32(c)', '7', 'Retrofit should be preferred over demolition more strongly; flood risk policies should cover surface water.', 'Policy DE1 sets a retrofit-first approach. Policy CR2 has been clarified to cover surface water flooding.'],
      ['Regulation 32(d)', '4', 'Urban greening factor targets should reflect the local nature recovery strategy.', 'Policy OS2 refers to the London local nature recovery strategy’s priorities.'],
      ['Regulation 32(e)', '8', 'Affordable housing should be required on smaller sites; more housing for older people is needed.', 'Policy S3 applies the London Plan’s affordable housing threshold. Housing for older people is addressed in Policy HS7.'],
      ['Regulation 32(i)', '6', 'The plan does not fully reflect Gateway 2 advice on tall buildings; some policies repeat national policy.', 'The tall buildings policy was revised after Gateway 2. Repetition of national policy has been removed.'],
      ['Regulation 32(j)', '4', 'Respondents asked for the consultation statement and the environmental report to be published sooner.', 'Both are published in the examination library with the plan.']
    ]
  },
  {
    id: 'changes',
    title: 'View summary of changes from Gateway 2',
    name: 'Summary of changes from Gateway 2',
    description: 'How the plan has changed since the Gateway 2 progress check, and why, so the assessor can see what has moved on.',
    intro: 'The Gateway 2 progress check was completed in October 2025. These are the main changes made to the plan since then, in plan order.',
    columns: ['Part of the plan', 'What changed', 'Why'],
    rows: [
      ['Policy S3: Housing', 'Housing target confirmed at 1,706 homes over the plan period.', 'Updated Strategic Housing Market Assessment and Gateway 2 advice.'],
      ['Policy HS1: Location of New Housing', 'Residential areas map updated to include two new sites.', 'Consultation responses and the updated housing land availability assessment.'],
      ['Policy S12: Tall Buildings', 'Tall buildings areas and heights revised.', 'Gateway 2 observations on the evidence for tall building contours.'],
      ['Policy DE1: Sustainable Design', 'Whole life carbon assessment required for all major development.', 'Climate change requirement (regulation 32(c)) and consultation responses.'],
      ['Policy OS2: Urban Greening', 'Urban greening factor targets aligned with the local nature recovery strategy.', 'Local nature recovery strategy published in 2026.'],
      ['Policies map', 'Flood risk areas and conservation area boundaries updated.', 'New Environment Agency data and a conservation area review.']
    ]
  }
]

// The programme officer already invited once Gateway 3 is complete. Invented.
const SEED_PROGRAMME_OFFICER = {
  firstName: 'Alex',
  lastName: 'Morgan',
  email: 'alex.morgan@example.com',
  addressLine1: 'Programme Office, Guildhall',
  addressLine2: 'PO Box 270',
  town: 'London',
  county: '',
  postcode: 'EC2P 2EJ',
  invitedAt: '2 November 2026'
}

// The hearings venue already booked once Gateway 3 is complete. Invented, at the City's real
// Guildhall address.
const SEED_VENUE = {
  name: 'Guildhall, Committee Room 1',
  addressLine1: 'Guildhall',
  addressLine2: 'Gresham Street',
  town: 'London',
  county: '',
  postcode: 'EC2V 7HH',
  details: 'Step-free access from the Basinghall Street entrance. A hearing loop is available. The public gallery seats 40.'
}

function getDocument (id) {
  return DOCUMENTS.find(document => document.id === id) || null
}

function getMeeting (id) {
  return MEETINGS.find(meeting => meeting.id === id) || null
}

function getTask (slug) {
  return TASKS.find(task => task.slug === slug) || null
}

module.exports = { STAGES, TASKS, MEETINGS, DOCUMENTS, SEED_PROGRAMME_OFFICER, SEED_VENUE, getTask, getMeeting, getDocument }
