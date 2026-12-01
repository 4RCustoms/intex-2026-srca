// Small enhancements only. Every page works with this file blocked or still
// loading, which matters on a slow connection.

// Phone menu.
const toggle = document.querySelector('.nav-toggle');
const nav = document.getElementById('site-nav');
if (toggle && nav) {
  toggle.addEventListener('click', () => {
    const open = nav.classList.toggle('is-open');
    toggle.setAttribute('aria-expanded', String(open));
  });
}

// Inquiry form: show only the questions that apply to the chosen type.
// The server repeats these rules, so this is a convenience, not the check.
const typeSelect = document.getElementById('inquiry_type');
if (typeSelect) {
  const show = () => {
    document.querySelectorAll('[data-show-for]').forEach((field) => {
      field.hidden = !field.dataset.showFor.split(' ').includes(typeSelect.value);
    });
  };
  typeSelect.addEventListener('change', show);
  show();
}

// "Share our message" panel (views/partials/share.ejs).
const shareBox = document.querySelector('.share__buttons');
if (shareBox) {
  const status = document.querySelector('.share__status');
  const caption = shareBox.dataset.caption;
  const say = (text) => { status.textContent = text; };
  const copy = async (text) => {
    try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
  };

  // Copy link needs the clipboard, so it only appears when JavaScript runs.
  const copyButton = shareBox.querySelector('[data-share="copy"]');
  copyButton.hidden = false;
  copyButton.addEventListener('click', async () => {
    const url = caption.slice(caption.lastIndexOf('http'));
    say((await copy(url)) ? 'Link copied.' : 'Copy this link: ' + url);
  });

  // Instagram and TikTok: hand the story image to the phone's share sheet.
  shareBox.querySelectorAll('[data-share="instagram"], [data-share="tiktok"]').forEach((link) => {
    link.addEventListener('click', async (event) => {
      const app = link.dataset.share === 'instagram' ? 'Instagram' : 'TikTok';
      const copied = await copy(caption);
      let file;
      try {
        const blob = await (await fetch(shareBox.dataset.story)).blob();
        file = new File([blob], 'srca-story.jpg', { type: 'image/jpeg' });
      } catch {
        return; // Offline or blocked: let the link download the image normally.
      }
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        event.preventDefault();
        try {
          await navigator.share({ files: [file], text: caption });
          say(`Choose ${app}${app === 'Instagram' ? ', then Story' : ''}.` + (copied ? ' The caption is copied: paste it on your post.' : ''));
        } catch (error) {
          if (error.name !== 'AbortError') say('Sharing did not work. The image will download instead.');
        }
      } else {
        // Computer or older phone: the link downloads the image.
        say(`Image saved. Open ${app}, add it to your ${app === 'Instagram' ? 'story' : 'post'}` + (copied ? ', and paste the caption we copied.' : '.'));
      }
    });
  });
}
