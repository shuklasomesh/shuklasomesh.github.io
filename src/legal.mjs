// /privacy/ and /terms/ : what the app really does, in plain words. Google, Meta and the others want both before they open their sign-in to everybody.
// Change the code first, then the sentence here. Never promise something the code does not do.
import { brandPage } from './brand.mjs';

const page = (cfg, o, inner) => brandPage(cfg, { ...o, body: `<article class="post"><h1>${o.h}</h1><p class="lede">${o.lede}</p><div class="prose">${inner}</div></article>` });
const CONTACT = '<a href="/somesh/#contact">Write to Somesh</a>';

export const privacyPage = (cfg) => page(cfg, { path: '/privacy/', title: 'Privacy · aicoworkerr', h: 'What we keep, and who sees it', lede: 'aicoworkerr is made and run by Somesh Shukla in India. This page says what the app stores, where it goes and how you remove it.', description: 'What aicoworkerr stores, which companies it uses, what it may do with your Gmail and other accounts, and how to delete everything.' }, `
<h2>What the app stores</h2>
<ul><li>Your email address, and a scrambled form of your password. The password itself is not stored.</li>
<li>What you hand over: links, notes, voice notes as text, chats you share, your resume, and what your coworkers write for you.</li>
<li>If you connect an account: its name, and the key that company gives us. The key is encrypted.</li>
<li>If you forward an email to your private address: who wrote it, the subject, the date, and the first 4,000 characters. Attachments are not kept.</li>
<li>If you check a website, with or without an account: we open its public pages the way any visitor can, and send the text of the front page to our AI to understand what it offers. That answer is kept for up to a day, longer only when nobody checks another website after it. We count how many websites are checked, not by whom. If you hand a website to your coworkers, its address and what they find stay in your account until you take it away.</li>
<li>If you write an idea: the idea, what each coworker made of it, and public posts and channels they found for it. Of a creator that is the public name, links, follower and view counts, and the address they put on their own page. It goes when you take the idea away.</li>
<li>The first version of an idea gets a link that cannot be guessed. Whoever has the link can open it, and you can close it in Builder. We count how often it is opened, not by whom.</li>
<li>If you use Grow: your follower numbers, the posts written for you (they go out by themselves only if you switch that on, and only to accounts you connected), and people it found in public posts or in a page you pasted: their public name, what they do, what they wrote and the link. People you did not keep go after ten days.</li>
<li>If the maker of this app writes to companies with Chief: what a company or its founder made public (a job post, a new product, the page of it, a first name and the address given there for writing to them), the mails, and the start of an answer. For small companies this can include the name and site from OpenStreetMap, and a sample page with their name whose address cannot be guessed. We note when that page was opened, not by whom. The mail ends with a link to the maker's portfolio that was made for you: it says hello with your first name, and tells him that this link was opened, and when. Nothing else about you or your device is noted. Whoever got no mail goes after three weeks. If you got a mail and want no more, say so in an answer, or ask to be removed at the address below. The address then stays only on the list of people never to write to.</li>
<li>If somebody speaks to your chat bot on a website, Google turns the recording into text. The recording is not kept; the text is part of the chat.</li>
<li>If you save a public post: its likes, comments and views as anyone can see them, counted once a day for the first month.</li>
<li>If you add an agent to the marketplace: what you write about it, shown to everybody once we let it in, and how many tasks it was given. If you give somebody else's agent a task, that text goes to the person who made it, without your name or address. We do not keep the task or the answer.</li>
<li>If you add yourself as a freelancer: your card (name, what you do, skills, town and the link to your work), shown to everybody once we let it in. When you write to a freelancer there, your words and the email address of your account go to that one person, so that they can answer. The last fifty such messages stay in their account until they remove them.</li>
<li>If you use the aicoworkerr browser on your computer: your sign-ins and passwords stay on that computer, in the program's own folder, and are never sent to us. While a job runs, the text and the names of the buttons on the page it works on go to our server and to the AI, so that it can choose the next step. When the words are not enough, a small picture of that page goes to the AI too, never of a page with a password, code or card field on it. Password, code and card fields are left out. We keep neither the pages nor the pictures. We keep your jobs with a short line for each step and the result, and a list of the last 300 things that went out in your name: the words, the place, the time and who said yes. If you press Show me once, what you press and write in that tab is written down until you press I am done; passwords are never written down, and you can take out any step before you keep it. We also keep what you taught it, and texts you wrote for several places, until you remove them. Close the program and nothing is read any more.</li>
<li>If you give your coworkers a goal for every day, we read the website you name and keep what was learned from it, the searches they use and what came of them. You can read, change and delete all of it. The website's text and the goal go to the AI. For hackathons, open lists on Devpost and other public sites are read.</li>
<li>If you ask how your business is doing: the address of your website, what is wrong on it, the competitors found or named by you with the title and prices on their front pages, public posts where people ask for such a thing, and whether an AI answer named you. It is looked at again every morning, and stops ten days after your last visit. The words of these pages go to the AI. Press Forget and all of it is gone.</li>
<li>If you leave "Remember my passwords on this PC" on, the Windows app keeps your passwords locked on that computer, so it can sign in again. It never shows them to us or to the AI: we only learn that the box was filled. The app also tells us which well-known sites are signed in, yes or no.</li>
<li>If you use the browser without a computer: it then runs at Cloudflare, and what you see, press and type goes through it. So that you stay signed in, its cookies are kept with us, locked with a key of the server. We do not keep what you type or the pictures of the pages. Press Forget and the cookies are gone.</li>
<li>If you said yes once to your team sending and posting for you: that yes, and a list of what went out. You can take it back in the app at any time.</li>
<li>If you connect an agent you have elsewhere: its name, the jobs you gave it and what it reported. Its address works like a key, and we keep only a fingerprint of it. The agent sees the jobs you gave it and nothing else.</li>
<li>If you talk to Chief, by typing, by voice, in Discord or in Telegram: about the last forty messages, a short summary of what came before, the rules you asked it to keep and the skills you taught it. A recording is turned into text by Google and not kept. When Chief looks something up, the question goes to Google or Tavily, and the page you name is read. Press Clear next to the talk and the messages and the summary are gone.</li>
<li>The cover image and the photo you make for your profile stay in your browser. The program that finds the background is loaded from jsDelivr and Google; your picture is not sent to them.</li></ul>
<p>There are no ads and no tracking scripts. Your browser remembers that you are signed in, with a cookie that works only on the coworkers' own addresses, and keeps a copy of your list so the app opens quickly.</p>

<h2 id="google">Your Google account</h2>
<p>When you connect Gmail, the app asks for one Gmail permission: sending email. With it your coworkers send the emails you press Send on, from your address. It also sees your email address, so you know which account is connected.</p>
<p>That permission does not let the app read your mail, so it does not read it. Reading mail, and the numbers of Google Search Console, is switched on only for the maker's own account. If it is ever offered to you, Google will ask you first, and this page will say so before that.</p>
<p>aicoworkerr's use and transfer of information received from Google APIs to any other app will adhere to the <a href="https://developers.google.com/terms/api-services-user-data-policy" rel="noopener">Google API Services User Data Policy</a>, including the Limited Use requirements. It is not sold, not used for ads, and not used to train AI models.</p>
<p>To end it, open <b>Your accounts</b> in the app, choose Gmail and press Disconnect. You can also remove the app in your <a href="https://myaccount.google.com/connections" rel="noopener">Google Account</a>.</p>

<h2>Your other accounts</h2>
<p>GitHub, LinkedIn, Instagram, Threads, Bluesky, Discord, Telegram, Slack and the others work the same way. You sign in on their page, they tell you what you allow, and you can end it in the app or with them. Nothing is posted or changed there without your yes. If you switch on Hands-free, your coworkers also finish the kinds of work you chose there without asking each time. The same is true for the aicoworkerr browser when you let it work without asking: then it posts, answers and sends in the accounts you signed in to there, up to the number you set for each day. You can stop it at any time. If you link your own private bot on Telegram or Discord, what is new is sent to you there as well, so it passes through that company until you remove the bot.</p>
<p>The website check in Discord (/check) sees the address you type and your Discord number. The number is used to count how often you ask, for one hour. To know how many different people use the bot, we also keep a fingerprint made from it with our own key. It cannot be turned back into your number, and it is deleted 60 days after you last used the bot. We keep how many checks were made in a day and in which server, not which website you asked about. In a server that added the bot, Discord passes us the messages of the channels the bot may see. We act only on messages that mention it and on links in channels where a manager typed /watch on, and we store none of them. We keep the name and size of the server and the channels that were switched on, until the bot is removed. If you send us an order with /build, we keep what you wrote, your Discord name and the email you gave, so that we can answer you.</p>

<h2>Who else handles it</h2>
<ul><li><b>Cloudflare</b> runs the server and the database, and receives emails you forward. Its own AI steps in when Google's is used up.</li>
<li><b>Google Gemini</b> does most of the thinking: it reads what you hand over so it can sort it and write for you. When Chief speaks, it also turns the words into sound. When you talk to Chief, your voice goes straight from your browser to Google while the talk is open, and Google sends the spoken answer back. On Google's free plan, Google may use that text to improve its products, and people there may read it. Do not hand over secrets.</li>
<li><b>Anthropic or Meta</b>, only if you connect your own Claude or Muse key. With your own Gemini key, the same work goes to Google under your account.</li>
<li><b>Tavily</b>, only if you connect your own search key: it gets the words that are searched for when Google's free search is used up.</li>
<li><b>GitHub</b> hosts this website, and <b>Google Fonts</b> supplies its letters.</li>
<li><b>Razorpay</b> takes the payment if you buy something. Card details go to them, not to us.</li></ul>
<p>Somesh runs the service and its database. The page for looking after accounts shows email addresses and counts, not what people saved.</p>

<h2>Removing it</h2>
<p>You can delete any single thing in the app. To remove everything, open <b>Settings</b> and press <b>Delete my account</b>. Your list, resume, connections and pages go at once. Cloudflare's own safety copies of the database disappear within 30 days.</p>
<p>Something you already sent or published stays where it went.</p>

<h2>Questions</h2>
<p>${CONTACT} to ask what is stored about you, to correct it, or to complain.</p>
<p>In force since 31 December 2026.</p>`);

export const termsPage = (cfg) => page(cfg, { path: '/terms/', title: 'Terms · aicoworkerr', h: 'The deal', lede: 'What you can expect from aicoworkerr, and what it expects from you. By making an account you agree to this page.', description: 'The terms for using aicoworkerr: what the service does, what you may not do with it, payments, and ending your account.' }, `
<h2>What you get</h2>
<p>Coworkers that read, sort and write for you, run by Somesh Shukla. They are software and use AI. They can be wrong, so read what they made before you send it. The app is new. It can change, pause or lose a feature, and there is no promise that it is always up.</p>
<h2>What stays yours</h2>
<p>What you hand over and what is made for you is yours. You let the app store and process it so that it can do the work. The <a href="/privacy/">privacy page</a> says how.</p>
<h2>What you are responsible for</h2>
<ul><li>What you send, post, merge or publish, also when you let Hands-free do it.</li><li>Having the right to connect an account and to share what is in it.</li><li>Keeping your password to yourself.</li></ul>
<h2>What is not allowed</h2>
<ul><li>Spam, or messages to people who asked you to stop.</li><li>Pretending to be someone else, fraud, harassment, or anything against the law.</li><li>Breaking the rules of the places you connect, such as Google, GitHub, LinkedIn or WhatsApp.</li><li>Attacking the service or trying to see other people's data.</li></ul>
<p>An account that does this can be closed.</p>
<p>If you let the aicoworkerr browser work without asking, you choose the accounts and the jobs, and what goes out there is yours. Some sites, LinkedIn and Instagram among them, do not allow automatic work and may limit an account.</p>
<h2>Money</h2>
<p>Making an account is free. If something costs money, the price is shown before you pay. ${CONTACT} if a payment went wrong.</p>
<h2>Ending it</h2>
<p>You can delete your account in Settings at any time.</p>
<h2>If something goes wrong</h2>
<p>The app is offered as it is. As far as the law allows, Somesh is not liable for losses that follow from using it. Rights that the law gives you and that cannot be signed away stay yours. Indian law applies.</p>
<p>Agents in the marketplace that other people made are theirs. We look at each one before it appears, but its maker answers for what it does and says. Freelancers there work for themselves: what you agree on, and what is paid, is between you and them.</p>
<p>In force since 31 December 2026.</p>`);
