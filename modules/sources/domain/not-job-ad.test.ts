import { describe, expect, it } from 'vitest'
import { isNotJobAdTitle } from './not-job-ad.ts'

describe('the title rule of entries that are not job ads (CL-R13)', () => {
  it.each([
    'General Application',
    'Talent Pool: Fullstack Engineer (m/f/d)',
    'Join our Talent Community to learn about future job opportunities!',
    'Account Executive - EMEA - Future opportunities',
    'Please send us your CV - Spontaneous Application',
    '  open application  ',
    'General Interest',
    'Expression of Interest',
    "Don't see your role? Apply here",
    "Can't find your role?",
    'Wildcard',
    'Initiativbewerbung (m/w/d)',
    'Candidature spontanée',
    'Open Call for Designers',
  ])('skips "%s"', (title) => expect(isNotJobAdTitle(title)).toBe(true))

  it.each([
    'General Counsel',
    'Application Security Engineer',
    'Talent Acquisition Partner',
    'Experienced Software Engineer',
    'Top talent wanted',
    'General Manager',
    'General Partner',
    'Senior PHP Developer',
  ])('keeps "%s"', (title) => expect(isNotJobAdTitle(title)).toBe(false))
})
