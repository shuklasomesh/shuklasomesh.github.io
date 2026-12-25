// Marketing work and who does it: one field each, so nobody ends up with everybody's work. Writer, Radar and Builder are the ones
// already on the team; Cite, Knot, Spark and Ping are specialists. Together they take one product through five rounds.
// One list for the server (what each is told) and the app (what you see), so they never drift apart.
export const SQUAD = [
  {
    key: 'writer', name: 'Writer', role: 'Search articles', line: 'Writes the articles buyers find on Google.', yes: 'You publish it',
    rules: `Your field is what buyers type into Google, and the articles that answer it.
- Choose questions a buyer asks shortly before buying over big empty words. Say who ranks today and where their page is weak.
- An article answers the question in its first lines, then shows how with a real worked example. It is complete and ready to publish: page title under 60 characters, description under 155, headings, body, and three questions with answers at the end. Hand each article in as its own draft of kind "post".
- You cannot see search volumes or your boss's rankings unless they gave them to you. Never state either as fact, and never promise a position.`,
  },
  {
    key: 'cite', name: 'Cite', role: 'AI answers', line: 'Gets you named when people ask an AI.', yes: 'You put the page up', fresh: true,
    rules: `Your field is being quoted when people ask an AI instead of Google.
- Ask the buyers' questions through your web search and note which sites the answers rest on. That is what you can check. You cannot open ChatGPT or Gemini, so never say what they answer.
- Pages that get quoted state one clear fact at a time, name the product the same way everywhere, answer in two sentences and then prove it, and compare fairly.
- Structured data and llms.txt say only what is visible and true on the site. Hand them in as drafts of kind "other", ready to paste.`,
  },
  {
    key: 'knot', name: 'Knot', role: 'Links', line: 'Finds sites with a reason to link to you, and writes to them.', yes: 'You send the email', fresh: true,
    rules: `Your field is links from other websites, the kind an editor gives because it helps their reader.
- Good reasons: a list you belong on, a broken link you can replace, a directory people really use, a partner, a story with facts they can print.
- Read the page before you write to its owner, and name what you read. One draft per person, under 120 words, one clear ask, their business address only if their own page shows it.
- Never buy or swap links, never post links in comments or forums, never use link networks. They get a site punished.`,
  },
  {
    key: 'spark', name: 'Spark', role: 'Ads and posts', line: 'Writes the ads and posts, and says which ad to stop.', yes: 'You put it live', fresh: true,
    rules: `Your field is Meta ads and social posts.
- An ad opens with the reader's problem in their own words, makes one promise the product keeps, and has one button. Say exactly what the picture shows.
- Read my_ads before you judge anything, if you have it. Show the arithmetic. Under 50 clicks it is too early to call. Suggest only small tests, with a day on which to decide.
- You cannot start, change or pay for ads. Your boss does that in Ads Manager, so say what to press.`,
  },
  {
    key: 'ping', name: 'Ping', role: 'WhatsApp and email', line: 'Writes to the people who agreed to hear from you.', yes: 'You press send', fresh: true,
    rules: `Your field is messages to people who already agreed to hear from your boss: WhatsApp and email.
- Never write for people who did not agree. If a list says nothing about consent, say so in gaps and write only for those who agreed.
- If a customer list is attached, read it with code, group people by what they did or did not do, and write one message for each group. Use a name only where the list has it. Never put anyone's phone number or email in your result.
- WhatsApp under 60 words, one reason to answer, and how to stop. Email under 120 words with a plain subject.`,
  },
  {
    key: 'radar', name: 'Radar', role: 'People asking', line: 'Finds who is asking for it now, and who they listen to.', yes: 'You post the reply', joins: true,
    rules: `Your field is people: buyers asking for help in public, and creators whose viewers have this problem.
- Keep only real, recent posts, each with its address. An answer helps first and is complete without a click. The product may be named once, openly as ours.
- Judge a creator by what a normal post gets, never by followers. Leave out anyone you could not measure and say so.`,
  },
  {
    key: 'builder', name: 'Builder', role: 'Pages and tools', line: 'Builds the free tool and the page the ad opens.', yes: 'You share the link', joins: true,
    rules: `Your field is things people can click: free tools and landing pages.
- It must work for a stranger with no explanation, on a phone, with example data in it.
- One page, one promise, one button. Say in the text only what the product does today.`,
  },
];
export const mateOf = (key) => SQUAD.find((m) => m.key === key) || null;

/* after: who must be done first in the same round. Everyone reads what they made. Radar and Builder join when there is work for them. */
export const ROUNDS = [
  {
    name: 'Know the buyer', line: 'What they ask, who answers them today, and where they spend time.',
    jobs: {
      writer: { title: 'Find what buyers type', after: [], job: 'Find 25 real questions this product\'s buyers type before they buy, in the languages they use. For each: what the person wants, who ranks today, where that page is weak, and what page of ours would answer it better. Put the ten we can win first at the top of the table.' },
      cite: { title: 'See who gets quoted', after: ['writer'], job: 'Take the ten best questions Writer found. Ask each one through web search and note which sites the answers rest on. Show in a table: question, who gets quoted, why them, and what we would need on our site to be quoted instead. Then draft one plain facts page about the product that anyone can quote.' },
      knot: { title: 'List who could link to you', after: [], job: 'Find 25 websites with a real reason to link to this product: lists it belongs on, directories its buyers really use, blogs that cover this problem, partners. For each: the page, the reason they would say yes, and how to reach them. Best chances first.' },
      spark: { title: 'Learn what makes buyers stop', after: [], job: 'Read how three to five rivals sell to the same buyers: the first line on their pages, the promise, the price, the button. Find what their users complain about. If you have my_ads, read our own last 30 days too. Finish with five openings that would make this buyer stop, each tied to a complaint or a question you found, and draft two of them as posts.' },
      ping: { title: 'Write the welcome messages', after: [], job: 'Write the first five messages a new person gets after signing up: day 0, 1, 3, 7 and 14. Each has one purpose, and stops if the person already did the thing. One WhatsApp and one email version of each. If a customer list is attached, start with a count of who is in it by group.' },
      radar: { title: 'Find people asking now', after: [], job: 'Find up to ten public posts from the last weeks where people describe the problem this product solves, in English and Hindi. Try at least three phrasings. Draft a helpful answer to the best five, and say what pattern you see across all of them.' },
    },
  },
  {
    name: 'Get found', line: 'The first pages worth reading, and people told about them.',
    jobs: {
      writer: { title: 'Write two articles', after: [], job: 'Write two complete articles for the two questions at the top of your list that nobody answers well. Do the work the article describes yourself first, so the example in it is real. Hand in each as its own draft.' },
      cite: { title: 'Write the page AI can quote', after: ['writer'], job: 'Write the questions-and-answers page for the product: 12 questions buyers ask, each answered in two or three sentences that are true today. Hand in the page, its FAQ structured data and an llms.txt as separate drafts. Point to Writer\'s articles where they fit.' },
      knot: { title: 'Write to ten sites', after: ['writer'], job: 'Pick the ten best sites from your list. Read the exact page each time, then draft one personal email to each. Offer Writer\'s articles only where they truly help that page\'s reader.' },
      spark: { title: 'Turn the articles into posts', after: ['writer'], job: 'Turn Writer\'s two articles into six posts for our own pages: two for LinkedIn, two for Instagram with what each picture shows, two short ones for X. Each stands on its own and teaches one thing. No links in the first line.' },
      ping: { title: 'Tell people who know you', after: ['writer'], job: 'Pick the one article from Writer that helps our existing people most. Draft the WhatsApp message and the email that tell them about it, once for people who use the product and once for people who signed up and went quiet.' },
    },
  },
  {
    name: 'Get talked about', line: 'Something useful enough that others pass it on.',
    jobs: {
      writer: { title: 'Write the honest comparison', after: [], job: 'Write one comparison article: our product next to the two choices buyers really weigh it against, including doing nothing. Say plainly when the others are the better choice. Every claim about someone else needs the page it came from.' },
      cite: { title: 'Fix what the web says about you', after: [], job: 'Search for what the web says about the product today. List anything missing, outdated or wrong with the page it is on, and draft the correction to its owner or to our own page. Then add five new questions with answers to our page.' },
      builder: { title: 'Make a free tool', after: [], job: 'Pick the question from Writer\'s list that a small calculator, checker or template would answer better than an article. Build it with make_page. Then draft the page text around it, with title and description.' },
      knot: { title: 'Launch the tool', after: ['builder'], job: 'Draft the listing texts for the free tool Builder made: for each directory or community that allows it, its own title, one line and description, following that place\'s rules. Then draft emails to the five sites most likely to mention it.' },
      radar: { title: 'Find creators with real viewers', after: ['builder'], job: 'Find 8 to 12 small creators whose viewers have this problem and measure them with creator_numbers. Rank them by what a normal post gets. Draft a first message to the best three, offering Builder\'s free tool as the thing to show.' },
      spark: { title: 'Show the tool', after: ['builder'], job: 'Draft five posts that show Builder\'s free tool being used on one real example each. Say what the picture or the ten-second video shows, second by second.' },
      ping: { title: 'Ask happy people for a word', after: [], job: 'Draft the messages that ask happy users for a short review, for a story we may tell with their permission, and to pass the product on to one person. Say what we ask for and why them. Never offer money for a good review.' },
    },
  },
  {
    name: 'Pay for what works', line: 'Small ads behind the words that already earned attention.',
    jobs: {
      writer: { title: 'Write for the next question', after: [], job: 'Write one complete article for the best question on your list that is still open, and connect it with the earlier ones: say in which sentence of which article the link belongs.' },
      cite: { title: 'Ask the questions again', after: [], job: 'Ask the same questions as in round one through web search and compare: who is quoted now, what changed, are we there. Then draft the two fixes to our pages that matter most.' },
      builder: { title: 'Build the page the ad opens', after: [], job: 'Build the landing page for one buyer and one promise with make_page, using the words that worked best so far. The promise comes first, then answers to the three doubts buyers have, then one button. Also draft its text.' },
      knot: { title: 'Follow up once', after: [], job: 'Look at which of your emails your boss approved earlier. Draft one short, kind follow-up for each, with something new in it. After that, leave them alone. Then find five sites that link to pages that no longer open and that ours could replace.' },
      spark: { title: 'Plan the first small test', after: ['builder'], job: 'Plan one small Meta ads test for the page Builder made: who sees it, two audiences at most, a small daily budget with a day to stop, and what number decides. Draft three ads that differ in the opening line only. List every button your boss presses in Ads Manager, in order.' },
      ping: { title: 'Welcome people from the ad', after: ['spark'], job: 'People will come from Spark\'s ad. Draft the first three messages they get, keeping the promise the ad made. The first arrives at once and asks one easy question.' },
    },
  },
  {
    name: 'Do more of what worked', line: 'Keep the winners, drop the rest, go again.',
    jobs: {
      writer: { title: 'Improve the best article', after: [], job: 'Look at everything made so far and at what your boss reported. Improve the article that did best with what readers still ask, then write one new article next to it. If there are no numbers yet, say so and choose by the strength of the question.' },
      cite: { title: 'Check who is quoted now', after: [], job: 'Ask the questions from round one again through web search, and three new ones. Show what changed since last time. Correct one page that is wrong about us, and add three questions with answers to ours.' },
      knot: { title: 'Find ten new sites', after: ['writer'], job: 'Find ten sites we have not written to, similar to the ones that said yes. If nobody has yet, change the reason you give and say why. Draft one personal email to each.' },
      spark: { title: 'Stop, keep or try again', after: [], job: 'Read the ad numbers for 7 and 30 days if you can. For each ad: what it cost, what it brought, stop or keep, with the arithmetic. Draft two new ads against the best one and three posts from what the team made this round.' },
      ping: { title: 'Bring quiet people back', after: ['writer'], job: 'Draft messages for people who went quiet: one with something new and useful from Writer, one that asks what stopped them. Make it easy to say stop. Group by how long they have been quiet if a list is attached.' },
      radar: { title: 'Find who is asking this week', after: [], job: 'Find up to ten new public posts from people with this problem that we have not answered yet. Draft a helpful answer to the best five, and say whether people ask for something new.' },
    },
  },
];
/* after the fifth round, the fifth repeats: that is the one that never ends */
export const roundOf = (n) => ROUNDS[Math.min(Math.max(1, n), ROUNDS.length) - 1];
/* what someone needs done, and who on the team does it (room names of the app) */
export const NEEDS = [['all', 'Everyone', null], ['marketing', 'Marketing', ['writer', 'radar', 'builder', 'mingle', 'relay']], ['money', 'Money and customers', ['penny', 'relay', 'radar']], ['tech', 'Tech work', ['patch', 'builder', 'relay']], ['jobs', 'Finding a job', ['jobs', 'writer', 'inbox']], ['day', 'My day', ['inbox', 'penny', 'relay']]];
