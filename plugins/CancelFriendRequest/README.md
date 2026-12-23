# CancelFriendRequest

This partial Windows x64 port adds **Cancel friend request** to a person's right-click menu in Sunbird. It appears for outgoing requests from the active account. Stock desktop Sunbird has no clickable profile-name action, so the button inside a profile is missing. Desktop profile tabs currently open through message actions.

## Install and use

1. Download [CancelFriendRequest.js](https://github.com/ImmortalWhisper/Sunbird-Plugins/releases/download/windows-2026.12.22/CancelFriendRequest.js).
2. Go to Settings → Sunbird → Plugins and install the local JavaScript file. Review the permissions. Enable the plugin when ready.
3. Right-click the person in the member list, in DMs or on a message author's name. Select **Cancel friend request**.
4. Check the recipient's username and ID, then choose **Cancel request**. **Keep request** or closing the dialog leaves it unchanged.

The target is [stock Sunbird prerelease 3b302f7](https://github.com/sunbird-tools/sunbird/tree/3b302f7453b153f6c09f8a2223ecf631cc49bb5b) on Windows x64. Your build must support Sunbird's user context menu. The row may be missing while the local cache catches up.

## Permissions and limits

- The gateway grant lets the plugin read outgoing IDs from the current account's local cache and refresh after relationship changes.
- With discord-read it checks your [relationships](https://docs.discord.food/resources/relationships) when you select the action and again after confirmation. It requires one matching outgoing request on both checks. Unexpected responses, account switches and relationship events during confirmation stop the operation. No data is saved to disk by this plugin.
- With discord-write the plugin sends one DELETE for the selected person after confirmation. It never retries automatically. If the outcome is uncertain, check Pending in Discord before doing anything else.

**Discord uses the same removal endpoint for several relationship types.** Checking and removing are separate operations. Acceptance between the final check and deletion could remove a new friendship. Avoid switching accounts during the operation.

## Verify offline

The single JavaScript file runs directly in Sunbird. Node 24 or newer can run the offline tests.

```sh
node --check CancelFriendRequest.js
node --test test.mjs
```

With TypeScript 5.9, replace the final path below with the path to the pinned Sunbird checkout.

```sh
tsc --allowJs --checkJs --strict --noEmit --target ES2022 --lib ES2022 CancelFriendRequest.js ../sunbird/crates/runtime/phoenix.d.ts
```

Tests exercise the plugin with in-memory SQLite, simulated user menus and local request handlers. They cover confirmation, duplicate clicks, changed relationships, account switches, missing cache data, network errors and exact request paths. No live Discord client or account was used.
