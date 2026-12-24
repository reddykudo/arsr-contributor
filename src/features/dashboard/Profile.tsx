import { useState, useEffect, type FormEvent } from "react";
import { api, getCsrf, csrfHeaderFor, type Csrf } from "./api";
import { Loading, PageHeading } from "./Shared";
type Profile = {
  contributorId: string;
  fullName: string;
  username: string;
  email: string;
  primaryPhone: string;
  secondaryPhone: string | null;
  status: string;
  category: { code: string; name: string };
  biography: string | null;
  profilePictureUrl: string;
  socialLinks: { platform: string; url: string; displayName: string | null }[];
};
function PublicLink({ username }: { username: string }) {
  const [message, setMessage] = useState("");
  const origin = location.origin;
  const url = new URL("/" + encodeURIComponent(username), origin).href;
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setMessage("Link copied.");
    } catch {
      setMessage("Select the link and copy it manually.");
    }
  }
  return (
    <section className="panel public-link">
      <h2>Your appreciation page</h2>
      <a href={url} target="_blank" rel="noopener noreferrer">
        {url}
      </a>
      <button type="button" className="button button-secondary" onClick={copy}>
        Copy link
      </button>
      <span role="status">{message}</span>
    </section>
  );
}

export function ProfilePage({
  csrf,
  onCsrf,
  onError,
  onNotice,
}: {
  csrf: Csrf | null;
  onCsrf: (token: Csrf) => void;
  onError: (message: unknown) => void;
  onNotice: (message: string) => void;
}) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [biography, setBiography] = useState("");
  const [secondaryPhone, setSecondaryPhone] = useState("");
  const [links, setLinks] = useState<Profile["socialLinks"]>([]);
  const [picture, setPicture] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [busy, setBusy] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [original, setOriginal] = useState<{
    biography: string;
    secondaryPhone: string;
    socialLinks: Profile["socialLinks"];
  } | null>(null);
  const profileChanged =
    original !== null &&
    (biography !== original.biography ||
      secondaryPhone !== original.secondaryPhone ||
      JSON.stringify(links) !== JSON.stringify(original.socialLinks));
  useEffect(() => {
    let active = true;
    api<Profile>("/api/v1/contributors/me")
      .then((result) => {
        if (!active) return;
        setProfile(result);
        setBiography(result.biography || "");
        setSecondaryPhone(result.secondaryPhone || "");
        setLinks(result.socialLinks || []);
        setOriginal({
          biography: result.biography || "",
          secondaryPhone: result.secondaryPhone || "",
          socialLinks: result.socialLinks || [],
        });
      })
      .catch((failure: unknown) => {
        setLoadFailed(true);
        onError(failure);
      });
    return () => {
      active = false;
    };
  }, [onError]);
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );
  function choosePicture(file?: File) {
    if (
      file &&
      (file.size > 5 * 1024 * 1024 ||
        !["image/jpeg", "image/png", "image/webp"].includes(file.type))
    ) {
      onError("Choose a JPG, PNG or WebP file up to 5 MB.");
      return;
    }
    onError("");
    if (preview) URL.revokeObjectURL(preview);
    setPicture(file || null);
    setPreview(file ? URL.createObjectURL(file) : "");
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    onError("");
    try {
      if (secondaryPhone && secondaryPhone === profile?.primaryPhone) {
        onError("Secondary phone must differ from your primary phone.");
        return;
      }
      const csrfToken = csrf ?? (await getCsrf());
      onCsrf(csrfToken);
      const form = new FormData();
      const update: Record<string, unknown> = {};
      if (original && biography !== original.biography)
        update.biography = biography || null;
      if (original && secondaryPhone !== original.secondaryPhone)
        update.secondaryPhone = secondaryPhone || null;
      if (
        original &&
        JSON.stringify(links) !== JSON.stringify(original.socialLinks)
      )
        update.socialLinks = links;
      if (Object.keys(update).length > 0)
        form.append(
          "profile",
          new Blob([JSON.stringify(update)], { type: "application/json" }),
        );
      if (picture) form.append("picture", picture);
      const updated = await api<Profile>("/api/v1/contributors/me/profile", {
        method: "PATCH",
        headers: csrfHeaderFor(csrfToken),
        body: form,
      });
      setProfile(updated);
      setBiography(updated.biography || "");
      setSecondaryPhone(updated.secondaryPhone || "");
      setLinks(updated.socialLinks || []);
      setOriginal({
        biography: updated.biography || "",
        secondaryPhone: updated.secondaryPhone || "",
        socialLinks: updated.socialLinks || [],
      });
      setPicture(null);
      choosePicture();
      onNotice("Your profile has been updated.");
    } catch (failure) {
      onError(failure);
    } finally {
      setBusy(false);
    }
  }
  if (!profile)
    return loadFailed ? (
      <div className="empty-state">
        <h3>We couldn’t load your profile</h3>
        <p>Your changes haven’t been submitted.</p>
        <button
          className="button button-secondary"
          onClick={() => location.reload()}
        >
          Try again
        </button>
      </div>
    ) : (
      <Loading title="Loading your profile…" />
    );
  return (
    <>
      <PageHeading
        eyebrow="YOUR DETAILS"
        title="Profile"
        subtitle="Keep your public profile up to date."
      />
      <PublicLink username={profile.username} />
      <form onSubmit={save} className="profile-layout">
        <section className="panel profile-main">
          <div className="panel-heading">
            <div>
              <h2>Profile information</h2>
              <p>
                Your name and account details are managed by the platform
                operator.
              </p>
            </div>
          </div>
          <div className="identity-grid">
            <label>
              Account status
              <input value={profile.status} readOnly />
            </label>
            <label>
              Full name
              <input value={profile.fullName} readOnly />
            </label>
            <label>
              Email address
              <input value={profile.email} readOnly />
            </label>
            <label>
              Primary phone
              <input value={profile.primaryPhone} readOnly />
            </label>
            <label>
              Category
              <input value={profile.category.name} readOnly />
            </label>
          </div>
          <label>
            Biography{" "}
            <span className="field-hint">{[...biography].length}/100</span>
            <textarea
              value={biography}
              rows={4}
              onChange={(event) => {
                if ([...event.target.value].length <= 100)
                  setBiography(event.target.value);
              }}
              placeholder="Tell people a little about your work"
            />
          </label>
          <label>
            Secondary phone{" "}
            <span className="field-hint">Optional · +91 format</span>
            <input
              type="tel"
              inputMode="tel"
              value={secondaryPhone}
              onChange={(event) => setSecondaryPhone(event.target.value)}
              placeholder="+919876543210"
              pattern="\+91[6-9][0-9]{9}"
            />
          </label>
          <div className="form-section-heading">
            <div>
              <h3>Social links</h3>
              <p>Share up to 10 approved HTTPS profiles.</p>
            </div>
            <button
              type="button"
              className="text-button"
              disabled={links.length >= 10}
              onClick={() =>
                setLinks((items) => [
                  ...items,
                  { platform: "WEBSITE", url: "", displayName: null },
                ])
              }
            >
              ＋ Add link
            </button>
          </div>
          {links.map((link, index) => (
            <div className="social-row" key={`${index}-${link.platform}`}>
              <select
                aria-label="Social platform"
                value={link.platform}
                onChange={(event) =>
                  setLinks((items) =>
                    items.map((item, itemIndex) =>
                      itemIndex === index
                        ? { ...item, platform: event.target.value }
                        : item,
                    ),
                  )
                }
              >
                {[
                  "WEBSITE",
                  "YOUTUBE",
                  "INSTAGRAM",
                  "FACEBOOK",
                  "LINKEDIN",
                  "X",
                  "GITHUB",
                ].map((platform) => (
                  <option key={platform}>{platform}</option>
                ))}
              </select>
              <input
                aria-label="HTTPS social link"
                type="url"
                pattern="https://.+"
                required
                value={link.url}
                onChange={(event) =>
                  setLinks((items) =>
                    items.map((item, itemIndex) =>
                      itemIndex === index
                        ? { ...item, url: event.target.value }
                        : item,
                    ),
                  )
                }
                placeholder="https://"
              />
              <input
                aria-label="Link display name (optional)"
                value={link.displayName || ""}
                maxLength={50}
                onChange={(event) =>
                  setLinks((items) =>
                    items.map((item, itemIndex) =>
                      itemIndex === index
                        ? { ...item, displayName: event.target.value || null }
                        : item,
                    ),
                  )
                }
                placeholder="Display name (optional)"
              />
              <button
                type="button"
                aria-label="Remove social link"
                className="remove-link"
                onClick={() =>
                  setLinks((items) =>
                    items.filter((_, itemIndex) => itemIndex !== index),
                  )
                }
              >
                ×
              </button>
            </div>
          ))}
          <div className="form-actions">
            <button
              className="button button-primary"
              disabled={busy || (!profileChanged && !picture)}
            >
              {busy ? "Saving…" : "Save changes"}
            </button>
          </div>
        </section>
        <aside className="panel picture-panel">
          <div className="eyebrow">PROFILE PICTURE</div>
          <div className="picture-preview">
            {preview || profile.profilePictureUrl ? (
              <img
                src={preview || profile.profilePictureUrl}
                alt="Profile preview"
              />
            ) : (
              <span>{profile.fullName.charAt(0)}</span>
            )}
          </div>
          <p>
            Upload a JPG, PNG, or WebP image up to 5 MB. It will be resized
            before storage.
          </p>
          <label className="button button-secondary upload-button">
            Choose image
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(event) => choosePicture(event.target.files?.[0])}
            />
          </label>
          {picture && (
            <button
              type="button"
              className="text-button clear-picture"
              onClick={() => choosePicture()}
            >
              Remove selected image
            </button>
          )}
        </aside>
      </form>
    </>
  );
}
