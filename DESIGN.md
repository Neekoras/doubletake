# Doubletake

**Idea:** A small workbench for making and turning a two-message sculpture. The preview is the largest working surface.

**Signature:** Front and Side controls show the actual messages and snap to their readable positions. The rotation slider shows the horizontal angle throughout a full orbit; direct dragging also changes the vertical angle.

**Motion:** During a camera turn, the dashed destination button and viewport label describe where the sculpture is going. The solid selection belongs to the current readable view. Grabbing the viewport cancels the turn immediately. Auto-turn uses the native switch state and a 140 ms thumb transition; reduced motion removes the thumb transition and snaps the camera to its destination.

**Palette:** Ink `#eef2f5` on charcoal `#17191f`, panels `#242a34`, viewport `#222a36`, and muted type `#b4bdc9`. Use steel blue `#bfd6ed` for Front and cyan `#a1dae5` for Side. A subdued dot grid separates the stage from its controls. The model uses cool tones until the user picks a custom color.

**Layout:** Use system sans and a compact masthead. Keep the camera controls on the viewport, and align the editor with the viewport on desktop. On phones the editor sits directly below the preview, with both fields visible together. Export and sharing sit with the editor; spacing and color are in Finish options. The range moves immediately; Front, Side, and Auto-turn snap between views when reduced motion is enabled.

**Print Check:** Place print choices above export. Show part counts and highlight components that do not reach the bed in amber while the inspection is open. Keep the normal camera controls available so hidden faces can be inspected. Apply print options instantly so the preview matches the download before export.
