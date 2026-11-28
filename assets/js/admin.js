import { supabase, isConfigured, MEDIA_BUCKET } from "./supabase.js";

const loginPanel = document.querySelector("#login-panel");
const dashboard = document.querySelector("#dashboard");
const loginMessage = document.querySelector("#login-message");
const uploadMessage = document.querySelector("#upload-message");
const albumList = document.querySelector("#admin-albums");

function showDashboard(show) {
  loginPanel.classList.toggle("hidden", show);
  dashboard.classList.toggle("hidden", !show);
}

async function checkAdmin() {
  if (!isConfigured) {
    loginMessage.textContent = "Add your Supabase URL and publishable key in assets/js/supabase.js first.";
    return;
  }
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;
  const { data, error } = await supabase.rpc("is_vault_admin");
  if (error || !data) {
    await supabase.auth.signOut();
    loginMessage.textContent = "This account is not authorised to administer the Vault.";
    return;
  }
  showDashboard(true);
  loadAlbums();
}

document.querySelector("#login-form").addEventListener("submit", async event => {
  event.preventDefault();
  if (!isConfigured) return;
  loginMessage.textContent = "Signing in…";
  const { error } = await supabase.auth.signInWithPassword({
    email: document.querySelector("#email").value,
    password: document.querySelector("#password").value
  });
  if (error) { loginMessage.textContent = error.message; return; }
  await checkAdmin();
});

document.querySelector("#sign-out").addEventListener("click", async () => {
  await supabase.auth.signOut();
  showDashboard(false);
});

async function loadAlbums() {
  const { data, error } = await supabase.from("albums")
    .select("id,title,status,release_date")
    .order("created_at", { ascending: false });
  if (error) { albumList.textContent = error.message; return; }
  albumList.replaceChildren();
  data.forEach(album => {
    const row = document.createElement("div");
    row.className = "admin-album";
    const title = document.createElement("span");
    title.textContent = album.title;
    const status = document.createElement("span");
    status.className = "status";
    status.textContent = album.status;
    row.append(title, status);
    if (album.status !== "published") {
      const publish = document.createElement("button");
      publish.textContent = "Publish";
      publish.addEventListener("click", async () => {
        const { error } = await supabase.from("albums").update({ status: "published" }).eq("id", album.id);
        if (error) alert(error.message);
        else loadAlbums();
      });
      row.append(publish);
    }
    albumList.append(row);
  });
  if (!data.length) albumList.textContent = "No albums yet.";
}

document.querySelector("#album-form").addEventListener("submit", async event => {
  event.preventDefault();
  uploadMessage.textContent = "Creating draft…";
  const title = document.querySelector("#album-title").value.trim();
  const files = [...document.querySelector("#audio-files").files];
  const artwork = document.querySelector("#artwork").files[0];
  if (!files.length) { uploadMessage.textContent = "Choose at least one audio file."; return; }

  const { data: album, error: albumError } = await supabase.from("albums").insert({
    title,
    description: document.querySelector("#album-description").value.trim(),
    release_date: document.querySelector("#release-date").value || null,
    release_type: document.querySelector("#release-type").value,
    status: "draft"
  }).select().single();
  if (albumError) { uploadMessage.textContent = albumError.message; return; }

  try {
    if (artwork) {
      const ext = artwork.name.split(".").pop().toLowerCase();
      const path = `albums/${album.id}/artwork-${crypto.randomUUID()}.${ext}`;
      const { error } = await supabase.storage.from(MEDIA_BUCKET).upload(path, artwork, { upsert: false });
      if (error) throw error;
      const { error: updateError } = await supabase.from("albums").update({ artwork_path: path }).eq("id", album.id);
      if (updateError) throw updateError;
    }

    for (let index = 0; index < files.length; index++) {
      const file = files[index];
      const ext = file.name.split(".").pop().toLowerCase();
      const path = `albums/${album.id}/tracks/${String(index + 1).padStart(2, "0")}-${crypto.randomUUID()}.${ext}`;
      uploadMessage.textContent = `Uploading ${index + 1} of ${files.length}: ${file.name}`;
      const { error: storageError } = await supabase.storage.from(MEDIA_BUCKET).upload(path, file, { upsert: false });
      if (storageError) throw storageError;
      const trackTitle = file.name.replace(/\.[^.]+$/, "").replace(/^\d+[\s._-]*/, "");
      const { error: trackError } = await supabase.from("tracks").insert({
        album_id: album.id,
        title: trackTitle || file.name,
        audio_path: path,
        track_number: index + 1,
        mime_type: file.type || null
      });
      if (trackError) throw trackError;
    }
    uploadMessage.textContent = "Draft album uploaded successfully.";
    event.target.reset();
    loadAlbums();
  } catch (error) {
    console.error(error);
    uploadMessage.textContent = `Upload stopped: ${error.message}. The album remains a draft; check its files before retrying.`;
  }
});

checkAdmin();
