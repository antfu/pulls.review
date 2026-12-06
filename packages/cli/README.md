# pulls.review

Review local git changes in the browser, grouped and summarized like a pull request on [pulls.review](https://pulls.review).

```sh
npx pulls.review               # the current branch against the default branch (or a ref picker on main)
npx pulls.review main...feat   # what feat adds since it forked from main
npx pulls.review v1..v2        # the tree diff between two revisions
npx pulls.review feat          # a branch against the default branch
npx pulls.review HEAD          # one commit against its parent
npx pulls.review --worktree    # uncommitted changes against HEAD, untracked files included
npx pulls.review owner/repo#1  # a GitHub pull request (or a github.com PR, compare, commit or repo URL)
npx pulls.review owner/repo#1 --from octocat  # the same, loading the latest AI analysis octocat shared on it
```

Run it inside a git repository to review local changes. Outside Git, open a GitHub URL directly or launch without a target to enter a link in the browser.

It serves on `localhost` through [devframe](https://github.com/devframes/devframe) and opens the page for the argument. In a repository, any other branch, range or commit can be picked from `/`. The tab is trusted with a one-time code printed in the terminal.

Inside a repository, reviewed marks and AI results are cached in `<git-common-dir>/pulls-review`. Outside Git the cache is shared by CLI runs started from any non-repository directory.

| Platform | User cache                                                             |
| -------- | ---------------------------------------------------------------------- |
| macOS    | `~/Library/Caches/pulls.review/`                                       |
| Linux    | `$XDG_CACHE_HOME/pulls.review/` (defaults to `~/.cache/pulls.review/`) |
| Windows  | `%LOCALAPPDATA%\pulls.review\Cache`                                    |

AI analysis can run through a coding agent already installed and signed in on the machine - [Claude Code](https://docs.anthropic.com/en/docs/claude-code), [OpenCode](https://opencode.ai), [Pi](https://github.com/earendil-works/pi), or [Codex](https://developers.openai.com/codex/cli) - instead of an API key: pick **Local agent** as the provider in Settings. The agent reads the patch and, for a local diff, the repository, with read-only tools; follow-up chat continues in its session.

GitHub pull requests open on the same `/gh/{owner}/{repo}/{number}` pages as the site, with comments and reviews, using the token from `GITHUB_TOKEN` (or `PULLS_REVIEW_GITHUB_TOKEN`), else from `gh auth token`.

To analyze a GitHub pull request in CI, use [`@pulls.review/actions`](../actions).
