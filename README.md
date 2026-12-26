# Wage Book

A one-person app to record attendance, place and wages, and money given to people on interest. It opens with a sign-in page. After signing in once, records are saved on the phone and online in Firebase.

Live at https://dhakas9360.github.io/Wage_Mangement/

After signing in there are two choices: **Labor** and **Interest**.

The **हिन्दी / English** button on the sign-in page and on the page with the two choices changes the language. Each phone remembers its own choice.

## Labor

- **Present:** tap once. It is saved for today, with the place shown above it.
- **Place:** filled in from last time. Type a new one, or tap a recent one.
- **Daily wage:** his usual wage is filled in and saved with the day. Change it for a half day. A new rate fills in by itself after two days.
- **Money received:** write the amount and tap Save.
- **All saved dates:** every date from every month stays in this list, with place, wage and money received. Tap a month to open or close it, or a date to change it.
- **Calendar:** tap the icon, then tap a missed day to fill it in. Green days are present.

## Interest

- **Add:** person, money given, interest (% a month or % a year), time, date given, return date, interest already given, and money already returned. The time and the return date follow each other, so fill in either one.
- **Expected interest** is simple interest on the full amount, from the date given to the return date. Extra days count as a part of a month.
- **Interest given** also shows the time it pays for, for example "for 3 months, till 1 Apr 2027".
- **Left to get** is shown with its sum: 50,000 + 12,000 (for 1 year) = 62,000, less the interest given and the money returned.
- **Edit** and **Remove** are on each person and ask first.

## Keep the records safe

Sign in once with the account made in the Firebase console. Every change is then saved on the phone first and copied online when there is internet. The line at the top says **Saved online** when nothing is waiting. After losing the phone, sign in on the new one and the records come back.

If two phones change the same day, the later change is kept.

**Save a copy** in the calendar screen still makes a file as an extra backup, and **Restore** loads it.

## Firebase setup

1. Free Spark plan, Firestore (Standard edition, production mode), and Email/Password sign-in.
2. Paste `firestore.rules` into Firestore > Rules and publish.
3. In Authentication > Settings > User actions, turn off **Enable create (sign-up)**.
4. For each person, add a user with their own password in Authentication > Users. Everyone sees only their own records. People who should share records use the same login. The owner of the Firebase project can see all records in the console.

The settings in `index.html` (`CONFIG`) only name the project and are meant to be public. The rules protect the records. Never put the password in this repository.

## Files

The whole app is `index.html`. `firestore.rules` decides who may open the online records. `sw.js` lets it open without internet. The earlier version for managing many workers is in the git history (commit `ede590b`).
