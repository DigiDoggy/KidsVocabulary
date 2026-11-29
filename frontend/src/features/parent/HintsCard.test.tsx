import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { resetHttpState } from '../../api/http';
import type { Hints, ToddlerReport } from '../../api/types';
import { App } from '../../App';
import { account, mockApi, parentTokens } from '../../test/mockApi';

const hints: Hints = { training: true, garden: true, wordSearch: true, toddler: true };
const child = {
  id: 7,
  name: 'Mari',
  birthDate: '2018-05-04',
  level: 'A1',
  nativeLang: 'et',
  targetLang: 'en',
  defaultWeekSize: 3,
  hints,
};
const report: ToddlerReport = {
  toddler: false,
  area: 'AUTO',
  lettersLang: 'et',
  dailyMinutes: 0,
  games: [],
  secondsPlayedToday: 0,
  extraSecondsToday: 0,
  secondsLeftToday: null,
  stickerCount: 0,
  items: [],
};

afterEach(() => {
  vi.restoreAllMocks();
  resetHttpState();
});

describe('hints card (parent)', () => {
  it('turns hints off per exercise and saves each switch at once', async () => {
    const api = mockApi({
      'POST /auth/refresh': parentTokens,
      'GET /account/me': account,
      'GET /children/7': child,
      'GET /children/7/home': { child, week: null, month: null },
      'GET /children/7/weeks': [],
      'GET /children/7/months': [],
      'GET /children/7/game-tasks': [],
      'GET /children/7/little': report,
      'PUT /children/7/hints': (call) => ({ body: { ...child, hints: call.body } }),
    });
    window.history.pushState({}, '', '/children/7');
    render(<App initialLang="en" />);

    const card = within((await screen.findByRole('heading', { name: 'Hints' })).closest('section')!);
    const training = card.getByRole('checkbox', { name: /Weekly training/ });
    const garden = card.getByRole('checkbox', { name: /Watering the garden/ });
    expect(training).toBeChecked();
    expect(card.getAllByRole('checkbox')).toHaveLength(4);

    await userEvent.click(training);
    await waitFor(() => expect(training).not.toBeChecked());
    await userEvent.click(garden);
    await waitFor(() => expect(garden).not.toBeChecked());

    const puts = api.called('PUT', '/children/7/hints');
    expect(puts).toHaveLength(2);
    expect(puts[0].body).toEqual({ ...hints, training: false });
    expect(puts[1].body).toEqual({ ...hints, training: false, garden: false });
  });
});
