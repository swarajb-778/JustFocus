export const QUOTE_CATEGORIES = [
  'All',
  'Motivational',
  'Inspirational',
  'Self Care',
  'Gratitude',
] as const;

export type QuoteCategoryFilter = (typeof QUOTE_CATEGORIES)[number];
export type QuoteCategory = Exclude<QuoteCategoryFilter, 'All'>;

export interface QuoteItem {
  id: string;
  text: string;
  author?: string;
  category: QuoteCategory;
}

export type GreetingPeriod = 'morning' | 'afternoon' | 'evening' | 'night' | 'generic';

export interface DynamicGreetingsPool {
  morning: readonly string[];
  afternoon: readonly string[];
  evening: readonly string[];
  night: readonly string[];
  generic: readonly string[];
}

export const QUOTES_LIBRARY: readonly QuoteItem[] = [
  // Motivational (21)
  {
    id: 'mot-01',
    text: 'Start with the smallest honest step; momentum will meet you halfway.',
    category: 'Motivational',
  },
  {
    id: 'mot-02',
    text: 'One uninterrupted block of deep work is worth a whole afternoon of half-focus.',
    category: 'Motivational',
  },
  {
    id: 'mot-03',
    text: 'You do not need a perfect mood to make meaningful progress.',
    category: 'Motivational',
  },
  {
    id: 'mot-04',
    text: 'Clear the desk, pick one priority, and let everything else wait its turn.',
    category: 'Motivational',
  },
  {
    id: 'mot-05',
    text: 'Consistency quietly accomplishes what intensity can only promise.',
    category: 'Motivational',
  },
  {
    id: 'mot-06',
    text: 'Finish the sentence, close the tab, keep moving forward.',
    category: 'Motivational',
  },
  {
    id: 'mot-07',
    text: 'Every masterwork began as an unfinished draft someone refused to abandon.',
    category: 'Motivational',
  },
  {
    id: 'mot-08',
    text: 'Progress rarely looks dramatic in the moment, yet it reshapes everything over weeks.',
    category: 'Motivational',
  },
  {
    id: 'mot-09',
    text: 'Protect the first twenty-five minutes and the rest of the hour follows naturally.',
    category: 'Motivational',
  },
  {
    id: 'mot-10',
    text: 'Trade multitasking for presence; watch how fast the list shrinks.',
    category: 'Motivational',
  },
  {
    id: 'mot-11',
    text: 'Show up for the process today and let the outcomes take care of themselves.',
    category: 'Motivational',
  },
  {
    id: 'mot-12',
    text: 'Action cures the fog that overthinking keeps alive.',
    category: 'Motivational',
  },
  {
    id: 'mot-13',
    text: 'Steady effort beats frantic sprints every single week.',
    category: 'Motivational',
  },
  {
    id: 'mot-14',
    text: 'A calm mind working on one thing is an unstoppable force.',
    category: 'Motivational',
  },
  {
    id: 'mot-15',
    text: 'Make today the session your future self will quietly thank you for.',
    category: 'Motivational',
  },
  {
    id: 'mot-16',
    text: 'Turn the big goal into a twenty-minute promise you can keep right now.',
    category: 'Motivational',
  },
  {
    id: 'mot-17',
    text: 'Discipline feels lighter the moment you stop negotiating with distractions.',
    category: 'Motivational',
  },
  {
    id: 'mot-18',
    text: 'Done with care will always outshine perfect stuck in your head.',
    category: 'Motivational',
  },
  {
    id: 'mot-19',
    text: 'Your attention is your rarest craft tool—place it where it matters.',
    category: 'Motivational',
  },
  {
    id: 'mot-20',
    text: 'Each completed block is proof that you follow through on your word.',
    category: 'Motivational',
  },
  {
    id: 'mot-21',
    text: 'Begin before you feel completely ready; clarity arrives through doing.',
    category: 'Motivational',
  },

  // Inspirational (21)
  {
    id: 'ins-01',
    text: 'Quiet rooms often hold the loudest breakthroughs.',
    category: 'Inspirational',
  },
  {
    id: 'ins-02',
    text: 'Curiosity turns ordinary hours into discoveries worth remembering.',
    category: 'Inspirational',
  },
  {
    id: 'ins-03',
    text: 'What you build with patience tends to endure.',
    category: 'Inspirational',
  },
  {
    id: 'ins-04',
    text: 'Small daily rituals quietly shape the architecture of a life.',
    category: 'Inspirational',
  },
  {
    id: 'ins-05',
    text: 'Even a single candle changes the mood of an entire room.',
    category: 'Inspirational',
  },
  {
    id: 'ins-06',
    text: 'Great craft grows in the unhurried spaces between notifications.',
    category: 'Inspirational',
  },
  {
    id: 'ins-07',
    text: 'Let your work reflect the care you wish to see in the world.',
    category: 'Inspirational',
  },
  {
    id: 'ins-08',
    text: 'Rivers carve canyons not by force, but by returning every day.',
    category: 'Inspirational',
  },
  {
    id: 'ins-09',
    text: 'New horizons open the moment you decide to look up from the noise.',
    category: 'Inspirational',
  },
  {
    id: 'ins-10',
    text: 'Every skill you admire in others was once unfamiliar in their hands too.',
    category: 'Inspirational',
  },
  {
    id: 'ins-11',
    text: 'Wonder is still available whenever you slow down enough to notice.',
    category: 'Inspirational',
  },
  {
    id: 'ins-12',
    text: 'The ideas you nurture today become the landscapes you walk through tomorrow.',
    category: 'Inspirational',
  },
  {
    id: 'ins-13',
    text: 'Create something gently, as though time were a friend rather than a race.',
    category: 'Inspirational',
  },
  {
    id: 'ins-14',
    text: 'There is quiet dignity in doing humble work extraordinarily well.',
    category: 'Inspirational',
  },
  {
    id: 'ins-15',
    text: 'Light always finds a way through when you keep the window clear.',
    category: 'Inspirational',
  },
  {
    id: 'ins-16',
    text: 'You are allowed to grow at the pace of real roots, not instant headlines.',
    category: 'Inspirational',
  },
  {
    id: 'ins-17',
    text: 'Simplicity is what remains when everything unnecessary steps aside.',
    category: 'Inspirational',
  },
  {
    id: 'ins-18',
    text: 'Bring warmth to the page, and people will feel it long after you close the book.',
    category: 'Inspirational',
  },
  {
    id: 'ins-19',
    text: 'Imagination thrives when you give it an uncluttered sky.',
    category: 'Inspirational',
  },
  {
    id: 'ins-20',
    text: 'Some of your finest chapters are still waiting on a blank page.',
    category: 'Inspirational',
  },
  {
    id: 'ins-21',
    text: 'Depth is its own kind of quiet rebellion in a hurried world.',
    category: 'Inspirational',
  },

  // Self Care (21)
  {
    id: 'sc-01',
    text: 'Unclench your jaw, drop your shoulders, and take one slow breath.',
    category: 'Self Care',
  },
  {
    id: 'sc-02',
    text: 'Rest is part of the rhythm of great work, never the opposite of it.',
    category: 'Self Care',
  },
  {
    id: 'sc-03',
    text: 'Drink a glass of water before starting the next block.',
    category: 'Self Care',
  },
  {
    id: 'sc-04',
    text: 'Look away from the screen for twenty seconds and soften your gaze.',
    category: 'Self Care',
  },
  {
    id: 'sc-05',
    text: 'Your worth is not measured by the length of your completed checklist.',
    category: 'Self Care',
  },
  {
    id: 'sc-06',
    text: 'Step away when the break bell rings; your brain consolidates best in stillness.',
    category: 'Self Care',
  },
  {
    id: 'sc-07',
    text: 'Be as patient with yourself today as you would be with a close friend.',
    category: 'Self Care',
  },
  {
    id: 'sc-08',
    text: 'Gentle pacing carries you farther than pushing past empty ever could.',
    category: 'Self Care',
  },
  {
    id: 'sc-09',
    text: 'You are allowed to close the laptop at the end of the day without guilt.',
    category: 'Self Care',
  },
  {
    id: 'sc-10',
    text: 'A five-minute stretch resets more energy than another hour of forcing it.',
    category: 'Self Care',
  },
  {
    id: 'sc-11',
    text: 'Listen when your mind asks for quiet; recharge before you run dry.',
    category: 'Self Care',
  },
  {
    id: 'sc-12',
    text: 'Leave room in your schedule for sunlight, tea, and unscheduled breath.',
    category: 'Self Care',
  },
  {
    id: 'sc-13',
    text: 'Not every hour needs to be optimized; some hours are meant to simply be lived.',
    category: 'Self Care',
  },
  {
    id: 'sc-14',
    text: 'Soft focus is still focus when you are recovering your strength.',
    category: 'Self Care',
  },
  {
    id: 'sc-15',
    text: 'Check in with your posture—sit tall and breathe deeply into your ribs.',
    category: 'Self Care',
  },
  {
    id: 'sc-16',
    text: 'Let go of yesterday’s unfinished items; today starts with a clean slate.',
    category: 'Self Care',
  },
  {
    id: 'sc-17',
    text: 'Peace of mind is a productivity multiplier worth protecting.',
    category: 'Self Care',
  },
  {
    id: 'sc-18',
    text: 'Slow mornings and unhurried breaks keep your creativity bright.',
    category: 'Self Care',
  },
  {
    id: 'sc-19',
    text: 'Notice how much calmer the task feels when you stop rushing the clock.',
    category: 'Self Care',
  },
  {
    id: 'sc-20',
    text: 'Honor your energy levels; match the task to the season of your day.',
    category: 'Self Care',
  },
  {
    id: 'sc-21',
    text: 'Taking care of yourself is the quiet foundation underneath every goal.',
    category: 'Self Care',
  },

  // Gratitude (21)
  {
    id: 'gra-01',
    text: 'Pause to appreciate a quiet space and a clear mind to think.',
    category: 'Gratitude',
  },
  {
    id: 'gra-02',
    text: 'Thankfulness turns a simple cup of coffee into a small celebration.',
    category: 'Gratitude',
  },
  {
    id: 'gra-03',
    text: 'There is always at least one small good thing unfolding right here.',
    category: 'Gratitude',
  },
  {
    id: 'gra-04',
    text: 'Be grateful for the curiosity that brought you to this desk today.',
    category: 'Gratitude',
  },
  {
    id: 'gra-05',
    text: 'Even ordinary afternoons become rich when you notice their warmth.',
    category: 'Gratitude',
  },
  {
    id: 'gra-06',
    text: 'Appreciate how far you have already traveled from where you began.',
    category: 'Gratitude',
  },
  {
    id: 'gra-07',
    text: 'A grateful heart works with less friction and deeper joy.',
    category: 'Gratitude',
  },
  {
    id: 'gra-08',
    text: 'Notice the light through the window, the steady breath, the chance to try again.',
    category: 'Gratitude',
  },
  {
    id: 'gra-09',
    text: 'Gratitude invites abundance into the minutes you already hold.',
    category: 'Gratitude',
  },
  {
    id: 'gra-10',
    text: 'Celebrate the tiny wins that rarely make a highlight reel.',
    category: 'Gratitude',
  },
  {
    id: 'gra-11',
    text: 'Every challenge you outgrew left behind quiet wisdom you carry now.',
    category: 'Gratitude',
  },
  {
    id: 'gra-12',
    text: 'Thank the past version of you who kept learning when it felt slow.',
    category: 'Gratitude',
  },
  {
    id: 'gra-13',
    text: 'Good music, warm light, and meaningful work are gifts worth savoring.',
    category: 'Gratitude',
  },
  {
    id: 'gra-14',
    text: 'When you count what is working, clarity returns to the room.',
    category: 'Gratitude',
  },
  {
    id: 'gra-15',
    text: 'Appreciate the freedom to learn something new today.',
    category: 'Gratitude',
  },
  {
    id: 'gra-16',
    text: 'Small kindnesses ripple farther than we ever get to measure.',
    category: 'Gratitude',
  },
  {
    id: 'gra-17',
    text: 'Let today’s focus be an offering of appreciation for the craft you love.',
    category: 'Gratitude',
  },
  {
    id: 'gra-18',
    text: 'Stillness becomes sweeter when you welcome it with gratitude.',
    category: 'Gratitude',
  },
  {
    id: 'gra-19',
    text: 'Remember the people cheering for you quietly from near and far.',
    category: 'Gratitude',
  },
  {
    id: 'gra-20',
    text: 'Enough is a peaceful place to build from.',
    category: 'Gratitude',
  },
  {
    id: 'gra-21',
    text: 'End the hour thankful for the effort you gave, however modest it felt.',
    category: 'Gratitude',
  },
] as const;

export const DYNAMIC_GREETINGS: DynamicGreetingsPool = {
  morning: [
    'Good morning, {name}.',
    'Rise and shine, {name}.',
    'Fresh morning light, {name}.',
    'Ready for a calm morning, {name}?',
    'A brand-new day awaits, {name}.',
    'Ease into the day, {name}.',
    'Morning clarity starts here, {name}.',
  ],
  afternoon: [
    'Good afternoon, {name}.',
    'Steady pace this afternoon, {name}.',
    'Keep your rhythm going, {name}.',
    'Warm afternoon focus, {name}.',
    'Making great headway, {name}.',
    'Let’s own the afternoon, {name}.',
    'One focused block at a time, {name}.',
  ],
  evening: [
    'Good evening, {name}.',
    'Cozy evening session, {name}.',
    'Winding down or wrapping up, {name}?',
    'Peaceful evening focus, {name}.',
    'Golden-hour momentum, {name}.',
    'Finishing strong tonight, {name}.',
    'Glad you’re here this evening, {name}.',
  ],
  night: [
    'Burning the midnight oil, {name}?',
    'Quiet late-night flow, {name}.',
    'Calm starry focus, {name}.',
    'Peaceful night owl session, {name}.',
    'The world is quiet—time to create, {name}.',
    'Late-night clarity, {name}.',
    'Rest soon after this block, {name}.',
  ],
  generic: [
    'Welcome back, {name}.',
    'Great to see you, {name}.',
    'Ready to focus, {name}?',
    'Let’s make today count, {name}.',
    'Find your calm flow, {name}.',
    'Deep work awaits, {name}.',
  ],
} as const;

export function getGreetingPeriod(hour: number): Exclude<GreetingPeriod, 'generic'> {
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 22) return 'evening';
  return 'night';
}

export function getQuotesByCategory(category: QuoteCategoryFilter): readonly QuoteItem[] {
  if (category === 'All') return QUOTES_LIBRARY;
  return QUOTES_LIBRARY.filter((q) => q.category === category);
}
