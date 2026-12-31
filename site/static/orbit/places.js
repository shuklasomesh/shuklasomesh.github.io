// Places where one thing can be said, and how people talk there. One list for the server (what the AI is told) and the app (what you can pick).
// post: the page where a new post is written. Places without it are for answers under other people's posts only.
export const SPOTS = {
  instagram: { name: 'Instagram', site: 'instagram.com', say: /instagram|insta\b|इंस्टा/i },
  facebook: { name: 'Facebook', site: 'facebook.com', say: /facebook|\bfb\b|फेसबुक|फ़ेसबुक/i, post: 'https://www.facebook.com/', how: '40 to 120 words, warm and plain, as the person and never as a page.', do: 'Press "What\'s on your mind", put the text in, press Post. When the box says it posts as something other than the person, stop.' },
  linkedin: { name: 'LinkedIn', site: 'linkedin.com', say: /linked ?in|लिंक्ड ?इन/i, post: 'https://www.linkedin.com/feed/?shareActive=true', how: '80 to 170 words. The first line has to carry it alone. Short paragraphs, at most three hashtags.', do: 'Start a post, put the text in, press Post.' },
  x: { name: 'X', site: 'x.com', say: /twitter|\bx\b|ट्विटर/i, post: 'https://x.com/compose/post', how: 'Under 260 characters, one thought, no hashtags.', most: 275, do: 'Put the text in the box, press Post.' },
  reddit: { name: 'Reddit', site: 'reddit.com', say: /reddit|रेडिट/i, post: 'https://www.reddit.com/submit', title: true, where: 'One community that really fits, written like r/name', how: 'A member talking to members: what was tried, what happened, one honest question. No selling, no hashtags. Whoever names their own thing says it is theirs.', do: 'Open the community first and read its rules beside the posts. When they forbid this kind of post, promotion or AI words, stop and say so. Else create a text post there: title, text, Post.' },
  threads: { name: 'Threads', site: 'threads.com', say: /threads|थ्रेड्स/i, post: 'https://www.threads.com/', how: 'Under 450 characters, like talking.', most: 490, do: 'Press "What\'s new", put the text in, press Post.' },
  medium: { name: 'Medium', site: 'medium.com', say: /medium|मीडियम/i, post: 'https://medium.com/new-story', title: true, how: 'An article of 350 to 600 words with a clear use for the reader: short paragraphs, concrete steps or a real example from what the person said.', do: 'Put the title in the title line and the text below it. Press Publish, then the last Publish in the window that opens. Leave the paywall off.' },
  devto: { name: 'DEV', site: 'dev.to', say: /\bdev\.?to\b|\bdev community\b/i, post: 'https://dev.to/new', title: true, how: 'An article of 300 to 600 words for programmers, with steps. Markdown.', do: 'Put in the title and the text, press Publish.' },
  indiehackers: { name: 'Indie Hackers', site: 'indiehackers.com', say: /indie ?hackers/i, post: 'https://www.indiehackers.com/new-post', title: true, how: '80 to 200 words to other founders: what you did, what you learned, one question.', do: 'Put in the title and the text, press the button that posts.' },
  youtube: { name: 'YouTube', site: 'youtube.com', proof: 'google.com', say: /you ?tube|यूट्यूब|यू ट्यूब/i },
  quora: { name: 'Quora', site: 'quora.com', say: /quora|क्वोरा/i },
};
const ALL = /every ?where|all (the )?(places|apps|sites|platforms)|har jagah|sab jagah|sabhi (jagah|app)|हर जगह|सब जगह|सभी जगह|हर ऐप|सब ऐप/i;
/* the places somebody names in a sentence. "everywhere" means where they are signed in */
export function spotsIn(words, signed = []) {
  const named = Object.keys(SPOTS).filter((k) => SPOTS[k].say.test(words)); if (named.length || !ALL.test(words)) return named;
  const open = Object.keys(SPOTS).filter((k) => signed.includes(SPOTS[k].proof || SPOTS[k].site)); return open.length ? open : ['linkedin', 'facebook', 'x', 'reddit', 'medium'];
}
