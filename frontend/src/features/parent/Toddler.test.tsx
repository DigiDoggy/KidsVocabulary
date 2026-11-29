import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { resetHttpState } from '../../api/http';
import type { ToddlerReport } from '../../api/types';
import { App } from '../../App';
import { account, mockApi, parentTokens } from '../../test/mockApi';

const child = {
  id: 7,
  name: 'Timo',
  birthDate: '2023-05-04',
  level: 'A0',
  nativeLang: 'et',
  targetLang: 'en',
  defaultWeekSize: 3,
  hints: { training: true, garden: true, wordSearch: true, toddler: true },
};

const report: ToddlerReport = {
  toddler: true,
  area: 'AUTO',
  lettersLang: 'et',
  dailyMinutes: 10,
  games: ['LETTER_INTRO', 'FIND_LETTER', 'NUMBERS'],
  secondsPlayedToday: 300,
  extraSecondsToday: 0,
  secondsLeftToday: 300,
  stickerCount: 4,
  items: [
    { kind: 'LETTER', item: 'a', status: 'KNOWN' },
    { kind: 'LETTER', item: 'b', status: 'SEEN' },
    { kind: 'DIGIT', item: '3', status: 'KNOWN' },
    { kind: 'DIGIT', item: '6', status: 'HARD' },
  ],
};

afterEach(() => {
  vi.restoreAllMocks();
  resetHttpState();
});

describe('toddler card (parent)', () => {
  it('shows what the child knows and saves the settings', async () => {
    const api = mockApi({
      'POST /auth/refresh': parentTokens,
      'GET /account/me': account,
      'GET /children/7': child,
      'GET /children/7/home': { child, week: null, month: null },
      'GET /children/7/weeks': [],
      'GET /children/7/months': [],
      'GET /children/7/game-tasks': [],
      'GET /children/7/little': report,
      'POST /children/7/little/extend': { ...report, extraSecondsToday: 600, secondsLeftToday: 900 },
      'PUT /children/7/little': (call) => ({
        body: { ...report, ...(call.body as object), lettersLang: 'en', toddler: false, items: [] },
      }),
    });
    window.history.pushState({}, '', '/children/7');
    render(<App initialLang="en" />);

    const card = (await screen.findByRole('heading', { name: 'Toddler area (ages 2–4)' })).closest('section')!;
    const box = within(card as HTMLElement);
    // jsdom has no Estonian voice and the mock API has no clips
    expect(await box.findByText(/No sound for Estonian on this device/)).toBeInTheDocument();
    expect(await box.findByText('The child now opens the toddler area')).toBeInTheDocument();
    expect(box.getByText(/Today: 5 min · 4 stickers/)).toBeInTheDocument();
    expect(box.getByText('A: knows')).toBeInTheDocument();
    expect(box.getByText('B: seen')).toBeInTheDocument();
    expect(box.getByText('Õ: not met yet')).toBeInTheDocument();
    expect(box.getByText('3: knows')).toBeInTheDocument();
    expect(box.getByText('6: mixes up')).toBeInTheDocument();
    expect(box.getByLabelText(/Find the number/)).not.toBeChecked();

    expect(box.getByText('Left today: 5 min')).toBeInTheDocument();
    await userEvent.click(box.getByRole('button', { name: '+10 minutes' }));
    expect(await box.findByText('Left today: 15 min (added: 10 min)')).toBeInTheDocument();
    expect(api.called('POST', '/children/7/little/extend')).toHaveLength(1);

    await userEvent.selectOptions(box.getByLabelText('Area'), 'SCHOOL');
    const letters = box.getByLabelText('Learn letters in') as HTMLSelectElement;
    expect([...letters.options].map((o) => o.value)).toEqual(['et', 'en', 'ru', 'de']);
    await userEvent.selectOptions(box.getByLabelText('Learn letters in'), 'en');
    await userEvent.clear(box.getByLabelText(/Minutes a day/));
    await userEvent.type(box.getByLabelText(/Minutes a day/), '15');
    await userEvent.click(box.getByLabelText(/Numbers/));
    await userEvent.click(box.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(api.called('PUT', '/children/7/little')).toHaveLength(1));
    expect(api.called('PUT', '/children/7/little')[0].body).toEqual({
      area: 'SCHOOL',
      lettersLang: 'en',
      dailyMinutes: 15,
      games: ['LETTER_INTRO', 'FIND_LETTER'],
    });
    expect(await box.findByText('Saved')).toBeInTheDocument();
    expect(box.getByText('The child now opens the usual area')).toBeInTheDocument();
    expect(box.getByText('Q: not met yet')).toBeInTheDocument();
  });
});
