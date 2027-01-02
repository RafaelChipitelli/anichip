# anichip on the iPhone

![The home, a show and the episodes on an iPhone](images/iphone.jpg)

It runs on the phone itself, so the computer can be off while you watch. You need the computer only to install it and to renew it.

**Before you start, know this:** Apple lets a free account install apps this way for **7 days at a time**. After that the app does not open until you connect the cable and install it again, which takes a minute. Your history stays.

## What you need

- An iPhone with iOS 17.4 or newer, and its cable.
- A computer with Windows.
- An Apple ID. Apple asks for its password to sign the app, and you type it in Sideloadly, a program that is not made by me or by Apple. I suggest [making a free Apple ID](https://account.apple.com/account) only for this, and not using your main one.

## Install it

**On the computer, only the first time**

1. Open [sideloadly.io](https://sideloadly.io) and press Download. Before the program, it offers **Web iTunes** and **Web iCloud**: install both. If you have them from the Microsoft Store, uninstall those first.
2. Install **Sideloadly**, and restart the computer.

**With the iPhone**

3. Download **[anichip.ipa](https://github.com/RafaelChipitelli/anichip/releases/latest/download/anichip.ipa)** on the computer.
4. Connect the iPhone with the cable, unlock it and tap **Trust**.
5. Open Sideloadly and drag `anichip.ipa` to the square on the left. Your iPhone shows up under **iDevice**.
6. Type your Apple ID and press **Start**. It asks for the password and, the first time, for the code Apple sends you.
7. Wait for it to finish. anichip is on your home screen.

**On the iPhone, only the first time**

8. Go to **Settings > General > VPN & Device Management**, tap your Apple ID and then **Trust**.
9. Go to **Settings > Privacy & Security > Developer Mode**, turn it on and let the iPhone restart. The option shows up only after step 7.

Open anichip and pick something to watch.

### Every 7 days

Connect the cable, open Sideloadly and press **Start** again. Do not delete the app from the phone, or its history goes with it.

### A new version

The app updates itself a few seconds after you open it. With **Automatic updates** off in the gear, tap **Update now** at the top instead. No cable needed. The 7 days go on counting.

Now and then a version changes the part that Apple signs, and the app tells you to install it from the PC: download [anichip.ipa](https://github.com/RafaelChipitelli/anichip/releases/latest/download/anichip.ipa) again and do steps 4 to 7. **From 0.12 or older to 0.13, do it this way too.**

## How to use it

| To | Do this |
|---|---|
| Show or hide the controls | Tap the video |
| Go back or forward 10 seconds | Tap twice on the left or right side |
| Change the subtitles | Tap their name at the top right |
| Open the next episode | Tap the arrow at the top, or **Next episode** at the end |
| Hear the English dub | Choose **English dub** on the page of the show |
| Add a favorite | Tap the star on the page of the show |
| See more options | Hold your finger on a show or an episode |
| Open the page of a show in **Continue watching** | Drag it to the left |
| Take a show out of your history | In **Continue watching**, drag it to the right. **Undo** brings it back |
| Load the page again | Pull it down from the top |
| Go back | Tap the arrow, or swipe from the left edge |

## Link the computer and the iPhone

Watch two episodes on the phone, open the computer, and it goes on from the third. This works through a private repository of yours on GitHub: a folder only you can open, with a file that has your history and favorites.

![The Sync devices page](images/sync.jpg)

1. **Make a free account** on [GitHub](https://github.com/signup), if you have none.
2. **Create the repository.** [This link](https://github.com/new?name=anichip-history&visibility=private) fills in the name, `anichip-history`. Check that it says **Private** and press **Create repository**.
3. **On the computer,** open anichip, click the gear and then **Sync devices**.
4. Click **Make a key**. On the page that opens:
   - under **Repository access**, choose **Only select repositories** and pick `anichip-history`;
   - leave the rest as it is and press **Generate token**;
   - copy the key. GitHub shows it only once.
5. Go back to anichip, paste the key and click **Turn on**.
6. **On the iPhone,** open anichip, tap the gear and **Sync devices**, and do steps 4 and 5 there, with a key of its own.

From then on it works by itself. Each device sends what you watched within a minute and brings what the others did when you open the home. What both already had is joined, and nothing is lost.

### Good to know

- **The key is like a password** for that repository. Do not send it to anyone. It opens nothing else in your account.
- **It lasts a year.** When it expires, Sync devices shows **Needs attention**: make another one.
- **To stop,** click **Turn off** in Sync devices. Each device keeps its history. You can also delete the key in [your GitHub settings](https://github.com/settings/personal-access-tokens).
- **It also works between two computers**, without an iPhone.

## If something goes wrong

| What you see | What to do |
|---|---|
| Sideloadly does not show the iPhone | Unlock it, tap **Trust**, and check that iTunes did not come from the Microsoft Store |
| "Untrusted Developer" on the iPhone | Do step 8 |
| The app closes or does not open | It has probably been 7 days: do [this](#every-7-days) |
| "This key cannot write in the repository" | Make another key with the link in the app, which asks for **Contents: Read and write** |
| "This key does not open the repository" | The key needs `anichip-history` in **Only select repositories** |
| An episode does not open | Look at **Service health**, in the gear |

Something else? [Tell me here](https://github.com/RafaelChipitelli/anichip/issues).

## New episode alerts

anichip tells you when a new episode comes out of a show you are up to date with. It is on unless you turn it off in the settings (the gear), and the iPhone asks once if anichip may notify you.

- Each alert is set for when the episode should be on the site, going by how long the last ones of that show took. It comes even with the app closed.
- Now and then the iPhone lets anichip look at the site while it is closed. Then the alert comes as soon as the episode is there, or waits if it is late. The iPhone chooses when, so an alert can still come a little before or after the episode.
- The alerts are worked out when you open the app. What you watched on the PC counts from the next time you open it on the iPhone.
