import { expect, it } from 'vitest'
import { pageName } from './pageName'

it('names the kind of page an address is, never whose or which team', () => {
  expect(
    Object.fromEntries(
      [
        '/',
        '',
        '/characters',
        '/characters/Danica',
        '/characters/Danica/talent',
        '/teams',
        '/teams/import',
        '/t/Ab3dE5',
        '/t/Ab3dE5/optimize',
        '/t/hu-tao-yelan-xingqiu-zhongli',
        '/teams/team_3',
        '/teams/team_3/',
        '/teams/team_3/optimize',
        '/teams/team_3/kqm',
        '/teams/team_3/Danica',
        '/teams/team_3/Danica/overview',
        '/teams/team_3/Danica/talent',
        '/teams/team_3/Danica/optimize',
        '/teams/team_3/Danica/upopt',
        '/artifacts',
        '/setting',
        '/mcp',
        '/doc/Weights',
        '/my own words',
      ].map((path) => [path, pageName(path)])
    )
  ).toEqual({
    '/': 'home',
    '': 'home',
    '/characters': 'characters',
    '/characters/Danica': 'character',
    '/characters/Danica/talent': 'character',
    '/teams': 'teams',
    '/teams/import': 'team-link',
    '/t/Ab3dE5': 'team-short-link',
    '/t/Ab3dE5/optimize': 'team-short-link',
    '/t/hu-tao-yelan-xingqiu-zhongli': 'team-guide',
    '/teams/team_3': 'team',
    '/teams/team_3/': 'team',
    '/teams/team_3/optimize': 'team-optimize',
    '/teams/team_3/kqm': 'team-kqm',
    '/teams/team_3/Danica': 'member',
    '/teams/team_3/Danica/overview': 'member',
    '/teams/team_3/Danica/talent': 'member-talent',
    '/teams/team_3/Danica/optimize': 'member-optimize',
    '/teams/team_3/Danica/upopt': 'member-upopt',
    '/artifacts': 'artifacts',
    '/setting': 'setting',
    '/mcp': 'mcp',
    '/doc/Weights': 'doc',
    '/my own words': 'other',
  })
})
