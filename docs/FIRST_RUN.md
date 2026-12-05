# First run: a checklist for Pratik

This is what to do the first time you use OurJob, and how to tell if each part works. It takes about 30 minutes, plus one overnight wait for the daily search. Note anything that looks wrong as you go, and send the list to Sam at the end (see the last section).

## Before you start

- The app's address, from Sam.
- The Google account you will sign in with. Send its email to Sam first: unless sign-in is open to everyone, Sam has to add it.
- A free Gemini API key. Create one at [Google AI Studio](https://aistudio.google.com/apikey). The app sends everything about you to Gemini with this key, under your own Google account. `/privacy` explains what goes where.
- Your CV as PDF, DOCX or Markdown. If you have them, also your LinkedIn profile saved as a PDF (on your profile: _More > Save to PDF_), your GitHub username and your portfolio address.

## 1. Sign in and add your key

1. Open the address and sign in with Google.
2. Go to _Settings > Your Gemini key_ and paste the key.

**OK when** the key is accepted. **Not OK** if sign-in says your email is not allowed (ask Sam to add it) or the key is refused (make a new one in AI Studio).

## 2. Build your profile (onboarding)

The app walks you through five steps: _Add your CV_, _More sources_, _Review profile_, _What you want_, _First search_.

1. Add your CV, then your LinkedIn PDF, GitHub and portfolio.
2. On _Review profile_, read every section: roles, dates, bullets, skills, education, projects. Fix anything wrong. This profile is the only thing the app knows about you, and every tailored CV is built from it.
3. On _What you want_, set your country (Bangladesh), time zone (Asia/Dhaka), the job titles you want and your minimum pay. You can change these later in _Settings > Search preferences_.

**OK when** the profile matches your real CV: every employer, title, date and degree is there and correct, and nothing was added that you did not write. **Not OK** if a section is missing, merged wrong or has facts that are not yours. Fix them by hand, and tell Sam which file caused it.

## 3. Tailor a CV to a real job

1. Find a job you would really apply to. Copy the whole job page (select all is fine, it does not need to be clean).
2. Open _Tailor_, paste it and start. You will see the steps run, ending with _Checking every fact against your profile_. It can take a minute or two.
3. Check the result:
   - _Preview_: one page, your format, nothing cut off.
   - _Changes_: every bullet comes from your profile. Look hard for anything invented: a skill you do not have, a number you never wrote, a tool you did not use, a sentence copied from the job post.
   - _Estimated ATS match_: the score, the keywords matched and the keywords missing. It is an estimate, not a real ATS result.
   - _Left out of this CV_: the job's keywords your profile does not show. If you really have one of them, use _I have this_ and write a true line about where you used it.
   - _Open in Overleaf_: the LaTeX opens and compiles to the same one page.
4. Try the _Edit_ tab on one bullet, and _Tailor again_ with another length or tone.

**OK when** the CV is true, fits one page, compiles in Overleaf and is something you would send. **Not OK** if anything is invented (the most important thing to report), the page overflows, Overleaf shows an error, or tailoring stops with an error more than once.

## 4. The first job search

On the _First search_ step (or on _Today_), start the search with _Run my first search_ if you see the button. Otherwise wait for the daily search, which runs every day at 00:30 UTC (6:30 in the morning in Dhaka).

When it has run, open _Today_ and check:

- Jobs are listed, best fit first. The line at the top says when the last search ran and how many companies it checked.
- Each job shows where it came from, when it was posted (within the last 7 days) and its pay. Pay, location or post date the job does not state shows as unknown, never as a guess.
- Jobs are grouped as _Open to you_, _Eligibility unclear_ and _Not open to you_.

Then open 10 jobs from _Open to you_ and follow each apply link. For each, check: the job is real and still open, it was posted in the last 7 days, it is remote, and someone living in Bangladesh can apply. Also look for the same job listed twice.

**OK when** most of the 10 pass. **Not OK** if a job is old, closed, not remote, limited to a country you are not in, or shown twice. Note the job's title, company and link for each.

A notice saying the last search finished more than 30 hours ago means the daily search did not run. Tell Sam.

## 5. Companies and the tracker

1. Open _Companies_. These are the companies whose own job boards are checked every day. If you can, use _Add a company_: paste the careers page of a company you like. It should find the board (Greenhouse, Lever, Ashby, Workable, SmartRecruiters or Recruitee) in about 10 seconds. Only owners can add companies; if you do not see the button, skip this.
2. Save a job from _Today_, then open _Tracker_ and move it to _Applied_. Add a note.
3. Press Ctrl + K and search for a job or a company.

**OK when** each of these does what it says. **Not OK** if a careers page you know uses one of those six boards is not found, or anything does not save.

## 6. The next morning

Open _Today_ again after the next daily search. Jobs you saw yesterday should no longer be marked new, and new ones should be. Jobs you dismissed should stay gone.

## What to send Sam

One message with:

- Each problem: what you did, what you expected, what happened, and the page address. A screenshot helps.
- For job problems: the job's title, company and link.
- Anything that felt slow, confusing or ugly, even if it worked.

Do not send your CV or your Gemini key. Sam does not need them to fix anything.
