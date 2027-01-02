<div align="center">

<img src="images/icon.png" width="96" alt="">

# anichip

**Pick an anime, press play. It remembers where you stopped.**

### <picture><img src="images/download.svg" width="24" align="absmiddle" alt=""></picture> [Download for Windows](https://github.com/RafaelChipitelli/anichip/releases/latest/download/anichip-setup.exe)

Also [on the iPhone](IPHONE.md), if you have a Windows computer to install it with.

Free and open source. No account, no ads in the app, nothing else to install.

</div>

![The home screen, ready to continue an episode](images/home.jpg)

## Start watching

1. **[Download](https://github.com/RafaelChipitelli/anichip/releases/latest/download/anichip-setup.exe)** the installer and open it.
2. Click **Install**, then **Finish**.
3. Find a show and click an episode.

**Windows will probably stop you at first.** It shows a blue screen saying it does not recognize the app. That is because I have not paid for the certificate that puts a verified name on an installer: anichip is free, and I make it in my spare time. All the code is on this page, if you want to see what it does or build it yourself. To continue, click **More info**, then **Run anyway**.

<div align="center"><img src="images/installer.png" width="520" alt="The installer, with the folder, the steps and the Install button"></div>

It works on Windows 10 and 11 (64-bit) and updates itself: a new version goes in the next time you open the app. To choose when, turn **Automatic updates** off in the gear.

## What you get

- **Continue where you stopped**, at the same episode and minute.
- **Next episode, Skip opening and Skip ending** buttons, right in the video.
- **Subtitles in 20 languages**, when the episode has them.
- **English dubs**, with a page of every show that has one.
- **What is new**: the latest episodes, what is popular, and each season with its dates.
- **Search** by any name, or browse by year and tag, from 1940 to what is only announced.
- **Favorites**, in a row of their own on the home screen.
- **Watch history**: how many shows, episodes and hours you have watched.
- **On your iPhone too**, going on from where you stopped on the computer.
- **Your history stays on your computer**, unless you turn on sync. Then it is also in a private place of your own.

![Episodes of a show, with the original audio or the English dub, and icons that open it on other sites](images/episodes.jpg)

| Keep favorites, and right-click for more | See what you watched |
|---|---|
| ![The row of favorites, and the right-click menu of a show](images/favorites.jpg) | ![Watch history, with the shows, episodes and hours](images/history.jpg) |

| Browse each season | Find what is dubbed |
|---|---|
| ![Shows of a season, with filters by year and tag](images/season.jpg) | ![Shows with an English dub](images/dubbed.jpg) |

## On your iPhone

![anichip on an iPhone: the home, a show and the episodes](images/iphone.jpg)

The same anichip, on the phone itself: the computer can be off. It is not in the App Store, so you install it with a cable, and connect it again every 7 days to renew it. **[How to install it, step by step](IPHONE.md)**

To go on from the same episode on both, **[link the computer and the iPhone](IPHONE.md#link-the-computer-and-the-iphone)**.

## Good to know while watching

<details>
<summary><b>Keys in the video window</b></summary>

| Key | What it does |
|---|---|
| `Space` or a click | Pause or play |
| `F` | Full screen |
| `←` `→` | Back or forward 5 seconds |
| `↓` `↑` | Back or forward 1 minute |
| `9` `0` | Volume down or up |
| `N` | Next episode |
| `Enter` | Skip the opening or the ending |
| `J` | Choose the subtitles |
| `V` | Hide or show subtitles |
| `Q` | Close and save your place |

</details>

<details>
<summary><b>Change the subtitles or the titles</b></summary>

Click the gear at the top right. **Subtitles** is the language for every show, and **Anime titles** changes the names everywhere: *Frieren: Beyond Journey's End* or *Sousou no Frieren*.

To change the subtitles during an episode, click their name next to the full screen button, or press `J`, and pick from the list. When an episode does not have your language, it opens in English and the app tells you.

</details>

<details>
<summary><b>Watch in English</b></summary>

On the page of a show, choose **Original** or **English dub** above the episodes. anichip remembers it for that show. New shows are often dubbed some episodes later: those not dubbed yet open in the original audio.

To find only dubbed shows, open **Dubbed**, or choose **English dub** in the results of a search. English subtitles start hidden over an English dub. To show them, pick them from the list of subtitles.

</details>

<details>
<summary><b>Mark episodes as watched</b></summary>

An episode counts as watched once its ending starts, or at 90% when anichip does not know where that is. To mark one by hand, click the circle on its picture. The episodes before it are marked too.

</details>

<details>
<summary><b>Favorites, and removing a show from your history</b></summary>

Click a show with the right button, in any list:

- **Add to favorites** puts a star on its cover and keeps it on the home screen, below Continue watching.
- **Remove from history** takes it off Continue watching and forgets its episodes. **Undo** shows for a few seconds. A favorite stays a favorite.

On an episode, the right button also offers **Play from the start** when you stopped in the middle.

</details>

<details>
<summary><b>See what you watched, and read more about a show</b></summary>

Click the gear at the top right, then **Watch history**. It counts your shows, episodes and hours, and says how many you are watching now. Filter it by watching, finished, paused, dropped, or by your score. For episodes marked by hand it uses the usual length of the show.

The icons next to each show, also on its own page, open it on MyAnimeList, AniList, LiveChart or Kitsu, in your browser.

</details>

## If something goes wrong

<details>
<summary><b>Find out what is not working</b></summary>

Click the gear, then **Service health**. It tests your internet and every site anichip depends on, and says what stopped and since when. A red dot on the gear means something is not working. anichip checks again every minute and tells you when it is back.

![Service health, with everything working](images/health.jpg)

</details>

<details>
<summary><b>Windows blocks it and there is no "Run anyway"</b></summary>

That is Smart App Control, which some Windows 11 computers have on. It can block programs without a paid signing certificate, such as this installer or its uninstaller, and it has no exception for a single app. You can still [run anichip from the code](DEVELOPING.md#run-from-the-code).

</details>

<details>
<summary><b>An episode does not open, or is missing</b></summary>

Look at **Service health**, in the gear: the video site may be down. New episodes can take a few hours to appear after they air. If it keeps happening, check for an update.

</details>

<details>
<summary><b>The update does not show up</b></summary>

Close the app and open it again. You can also download the installer from this page and open it: it finds your anichip and offers **Update**. Your list stays as it is.

</details>

<details>
<summary><b>The app stopped opening</b></summary>

Download the installer from this page and open it. When you already have the same version, it offers **Repair**, which puts every file back in place. Your list stays as it is.

</details>

<details>
<summary><b>How to uninstall</b></summary>

Go to **Settings > Apps > Installed apps**, find **anichip** and choose **Uninstall**. Your watch history stays in `%LOCALAPPDATA%\anichip`, in case you come back. Delete that folder to erase it.

</details>

Something else? [Tell me here](https://github.com/RafaelChipitelli/anichip/issues).

## Make it yours

I made anichip for free and I want it to stay free. [Fork it](https://github.com/RafaelChipitelli/anichip/fork) and change anything you like: the look, the features, the name. You do not need to ask. [DEVELOPING.md](DEVELOPING.md) shows how to run it, how it works and how to publish your own version. If you make something good and want it here too, open a pull request.

## Thank you

**[ani-cli](https://github.com/pystardust/ani-cli) is why anichip exists.** I watched anime with it in the terminal, and that gave me the idea of making an app. The way anichip finds the episodes is also a port of its code, in `provider.mjs` and `miruro.mjs`. If you like the terminal, use it, and give it a star.

anichip also stands on the work of:

| | |
|---|---|
| [mpv](https://mpv.io) | The video player on Windows |
| [hls.js](https://github.com/video-dev/hls.js) | The video player on the iPhone |
| [Node.js](https://nodejs.org) | Runs the app on Windows |
| [Microsoft WebView2](https://developer.microsoft.com/microsoft-edge/webview2/) | The window on Windows |
| [AniList](https://anilist.co) | The details of each show, the seasons, and what is popular or new |
| [TheTVDB](https://thetvdb.com) and ani.zip | The pictures, and the title and date of each episode |
| [AniSkip](https://github.com/aniskip/aniskip-api) | When openings and endings start, from its community |
| [Tabler Icons](https://tabler.io/icons) | Many of the icons |
| [Inno Setup](https://jrsoftware.org/isinfo.php) | The installer |
| [Sideloadly](https://sideloadly.io) | Puts the app on the iPhone |

None of them is part of anichip or answers for it.

## About

anichip is an unofficial personal project. It hosts no videos: they are streamed from third-party websites, which can change or stop working at any time. Whether you may watch them depends on the rules where you live.

The installer includes Node.js, mpv (GPL), hls.js and WebView2, with their licenses in the `licenses` folder of the installed app.

The license is [GPL-3.0](LICENSE): you may use, change and share anichip, and a changed version that you share must be open under the same license. `provider.mjs` and `miruro.mjs` are ports of code from ani-cli, which has that license too. The anime artwork, including the app icon and the pictures on this page, belongs to its owners and is not covered by it. The same goes for the logos of MyAnimeList, AniList, LiveChart and Kitsu.
