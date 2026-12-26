# Wage Book

A one-person app to record attendance, place and money. Records are saved on the phone and, after signing in once, also online in Firebase.

Live at https://dhakas9360.github.io/Wage_Mangement/

## Use

- **Present:** tap once. It is saved for today, with the place shown above it.
- **Place:** filled in from last time. Type a new one, or tap a recent one.
- **Daily wage:** his usual wage is filled in and saved with the day. Change it for a half day. A new rate fills in by itself after two days.
- **Money received:** write the amount and tap Save.
- **All saved dates:** every date from every month stays in this list, with place, wage and money received. Tap a month to open or close it, or a date to change it.
- **Calendar:** tap the icon, then tap a missed day to fill it in. Green days are present.

## Keep the records safe

Tap **Save online** and sign in once with the account made in the Firebase console. Every change is then saved on the phone first and copied online when there is internet. The line at the top says **Saved online** when nothing is waiting. After losing the phone, sign in on the new one and the records come back.

If two phones change the same day, the later change is kept.

**Save a copy** in the calendar screen still makes a file as an extra backup, and **Restore** loads it.

## Firebase setup

1. Free Spark plan, Firestore (Standard edition, production mode), and Email\/Password sign-in with one user.
2. Paste `firestore.rules` into Firestore > Rules, with that user's UID in place of `USER_UID`, and publish.
3. In Authentication > Settings > User actions, turn off **Enable create (sign-up)**.

The settings in `index.html` (`CONFIG`) only name the project and are meant to be public. The rules protect the records. Never put the password in this repository.

## Files

The whole app is `index.html`. `firestore.rules` decides who may open the online records. `sw.js` lets it open without internet. The earlier version for managing many workers is in the git history (commit `ede590b`).
