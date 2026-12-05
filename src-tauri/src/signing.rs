//! Label signatures. Label Studio can sign a label with your own key when it writes it. Then,
//! when that drive goes in, the "Run this?" card can say the launch command is one you wrote
//! (or someone whose key you trust), not something that turned up on a drive you picked up.
//!
//! - Your key is an Ed25519 key made the first time it's needed, kept in the app's config
//!   folder (`label-key`, never on the media).
//! - A signature covers the whole manifest except the signature itself, serialised with sorted
//!   keys and no spaces, and is stored as `"signature": "ed25519:<public key>:<signature>"`
//!   (both base64).
//! - The signature covers the manifest, which holds the launch command and the label. Images
//!   it names are separate files and aren't covered; they only change how the label looks.
//! - A signed label still asks before running (unless you turned that off): signing changes
//!   what the card says, not whether it asks.

use base64::{engine::general_purpose::STANDARD as B64, Engine};
use ed25519_dalek::{Signature, Signer, SigningKey, Verifier, VerifyingKey};
use serde_json::Value;
use std::path::Path;

#[derive(Debug, Clone, PartialEq)]
pub enum Check {
    /// No signature
    None,
    /// Signed, and the signature matches: by this public key (base64)
    Valid(String),
    /// Signed, but the manifest changed after signing, or the signature is malformed
    Invalid,
}

/// JSON with object keys sorted and no whitespace, so the same manifest always signs the same
/// bytes whatever order its keys were written in.
pub fn canonical(v: &Value) -> String {
    match v {
        Value::Object(o) => {
            let mut keys: Vec<&String> = o.keys().collect();
            keys.sort();
            let body: Vec<String> = keys.iter().map(|k| format!("{}:{}", Value::String((*k).clone()), canonical(&o[*k]))).collect();
            format!("{{{}}}", body.join(","))
        }
        Value::Array(a) => format!("[{}]", a.iter().map(canonical).collect::<Vec<_>>().join(",")),
        _ => v.to_string(),
    }
}

fn unsigned(man: &Value) -> Value {
    let mut m = man.clone();
    if let Some(o) = m.as_object_mut() {
        o.remove("signature");
    }
    m
}

/// Your key: loaded from `dir/label-key`, or made and saved there the first time.
pub fn key(dir: &Path) -> Result<SigningKey, String> {
    let path = dir.join("label-key");
    if let Ok(text) = std::fs::read_to_string(&path) {
        let bytes = B64.decode(text.trim()).map_err(|_| "label-key is damaged")?;
        let arr: [u8; 32] = bytes.try_into().map_err(|_| "label-key is damaged")?;
        return Ok(SigningKey::from_bytes(&arr));
    }
    let k = SigningKey::generate(&mut rand::rngs::OsRng);
    std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let tmp = path.with_extension("tmp");
    std::fs::write(&tmp, B64.encode(k.to_bytes())).map_err(|e| e.to_string())?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(&tmp, std::fs::Permissions::from_mode(0o600));
    }
    std::fs::rename(&tmp, &path).map_err(|e| e.to_string())?;
    Ok(k)
}

pub fn public_key(k: &SigningKey) -> String {
    B64.encode(k.verifying_key().to_bytes())
}

/// A short, readable form of a public key for the UI ("7F3A·C91E").
pub fn fingerprint(public: &str) -> String {
    let bytes = B64.decode(public).unwrap_or_default();
    let hex: String = bytes.iter().map(|b| format!("{b:02X}")).collect();
    if hex.len() < 8 {
        return hex;
    }
    format!("{}·{}", &hex[..4], &hex[hex.len() - 4..])
}

/// Signs a manifest, returning it with its `signature` set.
pub fn sign(man: &Value, k: &SigningKey) -> Value {
    let mut m = unsigned(man);
    let sig = k.sign(canonical(&m).as_bytes());
    m["signature"] = Value::String(format!("ed25519:{}:{}", public_key(k), B64.encode(sig.to_bytes())));
    m
}

pub fn check(man: &Value) -> Check {
    let Some(s) = man.get("signature").and_then(Value::as_str).filter(|s| !s.is_empty()) else { return Check::None };
    let mut parts = s.splitn(3, ':');
    let (Some("ed25519"), Some(public), Some(sig)) = (parts.next(), parts.next(), parts.next()) else { return Check::Invalid };
    let ok = (|| {
        let pk: [u8; 32] = B64.decode(public).ok()?.try_into().ok()?;
        let sig: [u8; 64] = B64.decode(sig).ok()?.try_into().ok()?;
        let vk = VerifyingKey::from_bytes(&pk).ok()?;
        vk.verify(canonical(&unsigned(man)).as_bytes(), &Signature::from_bytes(&sig)).ok()
    })();
    if ok.is_some() {
        Check::Valid(public.to_string())
    } else {
        Check::Invalid
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn sign_and_check() {
        let dir = std::env::temp_dir().join(format!("slotload-sign-{}", std::process::id()));
        let k = key(&dir).unwrap();
        assert_eq!(public_key(&key(&dir).unwrap()), public_key(&k), "the key is kept");
        let man = json!({ "slotload": 1, "volume": "STARFALL", "launch": { "default": "./starfall" } });
        let signed = sign(&man, &k);
        assert_eq!(check(&signed), Check::Valid(public_key(&k)));
        // Key order doesn't matter
        let reordered: Value = serde_json::from_str(&format!(
            r#"{{"launch":{{"default":"./starfall"}},"signature":{},"volume":"STARFALL","slotload":1}}"#,
            signed["signature"]
        ))
        .unwrap();
        assert_eq!(check(&reordered), Check::Valid(public_key(&k)));
        // Changing the launch command breaks it
        let mut tampered = signed.clone();
        tampered["launch"]["default"] = json!("rm -rf ~");
        assert_eq!(check(&tampered), Check::Invalid);
        assert_eq!(check(&man), Check::None);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
