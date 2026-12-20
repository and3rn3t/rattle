# Playground

Edit an exercise here and press **Check**. The file goes to the real AnTT, the same build and library that `demo/exercises/check.sh` uses, and you get its verdict and its full output. The [exercises page](exercises/README.md) explains what each one teaches and has hints.

{{playground}}

## What the verdicts mean

| Verdict | AnTT said |
|---|---|
| **Solved** | It accepted every declaration, and there are no holes left. |
| **Not finished** | It accepted what is there, but some `?name` holes remain. The output shows the goal for each one. |
| **Refused** | It rejected a declaration, or could not read the file. The first sentence of each message usually says what to do. [Reading AnTT's output](READING_OUTPUT.md) explains each kind. |
| **Limit reached** | The check ran out of time (20 seconds) or memory. A proof that loops, such as a recursive call that does not get smaller, can do this. |

Your edits stay in this browser until you press **Start again**. Nothing is saved on the server: each check runs in a fresh folder that is deleted when it ends.

## How it works

The page sends your file to a [Cloudflare Worker](https://developers.cloudflare.com/workers/), which passes it to a small pool of [containers](https://developers.cloudflare.com/containers/). Each container holds AnTT and the exercises' library, already checked, so a check only has to look at your file. The first check after a quiet spell starts a container and can take a few seconds; later ones take well under a second. The containers have no internet access. The code is in [`demo/site`](site/README.md).
