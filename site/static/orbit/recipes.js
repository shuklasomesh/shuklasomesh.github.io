// Whole jobs Chief knows how to do. The app draws the form from `fields`; the server turns the answers into the job (work.mjs).
// One list for both, so what the form promises is what the job says.
export const RECIPES = [
  {
    key: 'creators', name: 'Find creators for a product', line: 'Real views and likes, ranked. Not follower counts.',
    fields: [
      { key: 'product', label: 'Which product?', type: 'product' },
      { key: 'niche', label: 'Who should their viewers be?', hint: 'School principals and teachers in Madhya Pradesh', need: true },
      { key: 'where', label: 'Where?', options: ['YouTube', 'Instagram', 'Both'] },
      { key: 'names', label: 'Creators you already have in mind (optional)', type: 'long', hint: 'Handles or links, one per line' },
    ],
    goal: (v) => `Find the creators who would sell this product best.\nTheir viewers should be: ${v.niche}\nWhere: ${v.where || 'YouTube'}${v.names ? `\nAlso check these: ${v.names}` : ''}
How: search for small and mid-size creators in this niche as well as the obvious big ones, 8 to 15 names in all. Get real numbers for every one with creator_numbers; leave out any you could not measure and say so. Judge fit from what their recent posts are about. Pick the best 3 to 5: a typical post's views matter more than followers. For the top 3, draft a short first message that names something real from their recent posts, says what the product is and proposes one simple paid or barter idea. Never state a price they charge unless a page says it.`,
  },
  {
    key: 'pitch', name: 'Win someone who posted a need', line: 'A post like "I need someone to build AI agents". It makes proof, not just a message.',
    fields: [
      { key: 'post', label: 'The post, or its link', type: 'long', hint: 'Paste the whole post. A LinkedIn link often hides the text.', need: true },
      { key: 'who', label: 'What do you know about them? (optional)', hint: 'Name, company, website' },
      { key: 'edge', label: 'What should they remember about you? (optional)', hint: 'I run this live for a government school' },
    ],
    goal: (v) => `Someone posted a need and I want to be the obvious person to pick.\nThe post: ${v.post}${v.who ? `\nAbout them: ${v.who}` : ''}${v.edge ? `\nWhat I want them to remember: ${v.edge}` : ''}
How: read about them and their company first if there is a name or a site. Work out what they really need done in the first two weeks, which may be different from what they wrote. Use make_page to build one small working sample of exactly that: something they can click, with their kind of data, marked as a sample. Then draft (1) a comment under the post, 2 to 4 sentences, useful by itself, (2) a direct message under 90 words that opens with their problem and offers the sample as [page link], (3) an email version. End with a plan for the first 7 days with what they get on which day, and the three questions they will ask me with honest answers. Use only facts about me from my profile and memory. Never invent clients, numbers or years.`,
  },
  {
    key: 'marketing', name: 'Run a marketing round', line: 'Finds people asking, answers them, writes the post, finds creators, drafts the broadcast.',
    fields: [
      { key: 'product', label: 'Which product?', type: 'product' },
      { key: 'focus', label: 'Anything to push this week? (optional)', hint: 'Admissions season, fee reminders' },
    ],
    goal: (v) => `Run one full marketing round for this product.${v.focus ? `\nThis week, push: ${v.focus}` : ''}
How, in this order, each step feeding the next: (1) find_posts for people describing the problem this product solves, in their own words; try two or three different phrasings. (2) For the best 3 to 5, draft a comment that truly answers their question in simple words. If the product fits, one last line may mention it and must say it is mine. (3) From the question that came up most, draft one post for my own page: the answer, a worked example, no hype. (4) Name 3 to 5 creators whose viewers have this problem and get their real numbers; draft a message to the best one. (5) Draft one WhatsApp message under 60 words for people who already agreed to hear from me, ending with how to stop. Finish with the pattern you saw across the posts, and the one thing to do first tomorrow.`,
  },
  {
    key: 'customers', name: 'Find people who need it now', line: 'People asking in public this week, each with a useful answer ready.',
    fields: [
      { key: 'product', label: 'Which product?', type: 'product' },
      { key: 'who', label: 'Who is the right customer?', hint: 'Coaching centres with 50 to 500 students', need: true },
    ],
    goal: (v) => `Find people who need this product now.\nThe right customer: ${v.who}
How: use find_posts with at least three different phrasings of the problem, and search_web for places where these people ask or list what they need. Keep only real, recent, reachable people or businesses, at most 8, each with the page you found them on. For each, draft a first message that answers their question before it mentions the product. Say plainly if fewer than 5 good ones exist.`,
  },
  {
    key: 'rival', name: 'Study a rival', line: 'What they do well, where they fail people, and what to build because of it.',
    fields: [
      { key: 'rival', label: 'Who?', hint: 'Name or website', need: true },
      { key: 'product', label: 'Compared with?', type: 'product' },
    ],
    goal: (v) => `Study this rival: ${v.rival}
How: read their own site and pricing page, then what their users say in reviews and forums, good and bad. Put price, who it suits, what they do better than us and where users complain in a table with a source for every row. Finish with the three things we should build or say because of this, the smallest first. Do not claim anything about them that no page says.`,
  },
  {
    key: 'ads', name: 'Check my ads', line: 'What your Meta ads cost, what they brought, what to stop and what to try.',
    fields: [
      { key: 'product', label: 'Which product?', type: 'product' },
      { key: 'want', label: 'What should an ad bring you?', hint: 'A school that asks for a demo', need: true },
    ],
    goal: (v) => `Check my Meta ads.\nWhat an ad should bring: ${v.want}
How: read my_ads for 7 and for 30 days. If there are no campaigns, say so and plan the first small test instead. For each campaign: what it cost, what it brought, and cost per result, with the arithmetic shown. Do not judge a campaign on fewer than 50 clicks; say it is too early. Then say which one to stop, which to keep and why. Draft two new ads (kind "post"): first line that names the reader's problem, the text, the button, and what the picture should show. Suggest a budget only as a small test with a day on which to decide. You cannot change ads; my next steps must say what I press in Ads Manager. Never promise results.`,
  },
  {
    key: 'free', name: 'Something else', line: 'Say it in your own words.',
    fields: [{ key: 'job', label: 'What should get done?', type: 'long', hint: 'List 20 coaching centres in Indore with a website and a phone number, and tell me which ones have no app.', need: true }],
    goal: (v) => v.job,
  },
];
export const recipeOf = (key) => RECIPES.find((r) => r.key === key) || null;
