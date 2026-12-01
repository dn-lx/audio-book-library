# Content and voice preparation

Book media and text are private inputs. Keep credentials and book files out of Git. A clean checkout starts with an empty packaged library; readers may import their own books. The former book-specific setup is preserved on legacy/manifestation.

The optional private library uses capability authentication, immutable file hashes and bounded paths. Configure its endpoint and build key explicitly when needed; set the required flag to fail a build when its configured source is unavailable. Never log credentials or signed URLs.

Each segment may contain optional word cues with chapter times and UTF-16 offsets. Cues must be bounded, ordered and non-overlapping; passage-only imports remain supported.

Google narration requests remain disabled under the owner’s $0 policy. The offline preparation path does not authorize provider requests.
