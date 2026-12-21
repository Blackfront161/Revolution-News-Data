"""Restricted metadata admission; never copy a feed body or publisher media."""
from urllib.parse import urlsplit, unquote


REGION_ALIASES = {"Global": "Global", "Europe": "Europe", "Europa": "Europe", "Africa": "Africa", "Afrika": "Africa", "North America": "North America", "Latin America": "Latin America", "Asia": "Asia", "Asien": "Asia", "Australia & NZ": "Australia & NZ"}
TOPICS = {"Labor Struggles", "Antifascism", "Antisexism", "Queer-Feminism", "Antiracism", "No Borders", "Anticapitalism", "Theory & Strategy", "Anticolonialism", "Anti-Imperialism", "Squatting & Housing", "Demonstrations", "Anti-Rep & Prisons", "Cyberactivism", "No War", "Animal Liberation", "Eco-Anarchism", "Indigenous Struggles", "Radical Health & Disability", "Libraries", "Movement News", "Sports"}


def metadata_categories(categories, continent):
    values = categories if isinstance(categories, list) else []
    result = list(dict.fromkeys(REGION_ALIASES.get(str(value), str(value)) for value in values if value))
    if not set(REGION_ALIASES.values()).intersection(result):
        result.insert(0, REGION_ALIASES.get(str(continent), "Global"))
    if not TOPICS.intersection(result):
        result.append("Movement News")
    return result


def _exclude_sport_audio(entry):
    """Fail closed on malformed optional feed fields for opted-in sport sources."""
    if not isinstance(entry, dict):
        return True
    link = entry.get("link")
    if not isinstance(link, str) or not link.strip():
        return True
    endings = (".mp3", ".mpga", ".m4a", ".m4b", ".aac", ".ogg", ".oga",
               ".opus", ".wav", ".flac", ".aiff", ".aif", ".wma", ".amr",
               ".ape", ".alac", ".m3u", ".m3u8", ".pls")

    def audio_url(value):
        if not isinstance(value, str):
            return True
        try:
            parsed = urlsplit(value.strip())
            parsed.port  # Invalid ports must not escape as exceptions.
            return unquote(parsed.path).casefold().endswith(endings)
        except ValueError:
            return True

    def audio_type(value):
        if value is None:
            return False
        if not isinstance(value, str):
            return True
        mime = value.split(";", 1)[0].strip().casefold()
        return mime.startswith("audio/") or mime in {
            "application/ogg", "application/x-ogg", "application/x-mpegurl",
            "application/vnd.apple.mpegurl"}

    try:
        parsed = urlsplit(link.strip())
        parsed.port
        if (parsed.scheme != "https" or not parsed.hostname
                or parsed.username or parsed.password):
            return True
    except ValueError:
        return True
    if audio_url(link) or audio_type(entry.get("type")):
        return True
    for key in ("enclosures", "links"):
        values = entry.get(key)
        if values is None:
            continue
        if not isinstance(values, (list, tuple)):
            return True
        for value in values:
            if not isinstance(value, dict):
                return True
            if audio_type(value.get("type")):
                return True
            for field in ("href", "url"):
                if field in value and (not value[field] or audio_url(value[field])):
                    return True
    tags = entry.get("tags")
    if tags is None:
        return False
    if not isinstance(tags, (list, tuple)):
        return True
    for value in tags:
        if isinstance(value, dict):
            value = value.get("term", "")
        if not isinstance(value, str):
            return True
        if any(term in value.casefold() for term in ("podcast", "vds/nds", "vds / nds")):
            return True
    return False


def metadata_article(feed, entry, continent):
    """Return a link record for an explicitly restricted source, or reject it."""
    if feed.get("importMode") != "metadata-only":
        raise ValueError("metadata-only admission required")
    if feed.get("metadataExcludeAudio") and _exclude_sport_audio(entry):
        return None
    link = str(entry.get("link") or "").strip()
    parsed = urlsplit(link)
    home = urlsplit(str(feed.get("homepage") or ""))
    if (parsed.scheme != "https" or parsed.username or parsed.password
            or not home.hostname or parsed.hostname != home.hostname):
        return None
    title = str(entry.get("title") or "").strip()
    if not title:
        return None
    categories = metadata_categories(feed.get("categories"), continent)
    reviewed_topic = (feed.get("metadataTopicOverrides") or {}).get(link)
    if isinstance(reviewed_topic, dict) and reviewed_topic.get("title") == title:
        categories = metadata_categories(
            [value for value in categories if value in REGION_ALIASES.values()]
            + [value for value in reviewed_topic.get("topics", []) if value in TOPICS], continent
        )
    region = next(value for value in categories if value in REGION_ALIASES.values())
    topic = next(value for value in categories if value in TOPICS)
    # This sentence is WRN-authored. Even an RSS summary may contain a full text.
    return {
        "kontinent": continent,
        "categories": categories,
        "primaryRegion": region,
        "primaryTopic": topic,
        "secondaryTopics": [value for value in categories if value in TOPICS and value != topic],
        "classificationConfidence": 0.4,
        "classificationMethod": "source-metadata-only",
        "editorialReview": True,
        "editorialReviewReasons": ["headline-only metadata record"],
        "quelleName": feed["name"],
        "author": feed["name"] if feed.get("metadataExcludeAudio") else str(entry.get("author") or "Unknown").strip(),
        "title": title,
        "link": link,
        "pubDate": entry.get("published") or entry.get("updated") or "",
        "content": "Überschrift und Originalverweis. Den Beitrag auf der Originalseite lesen.",
        "contentComplete": False,
        "image": "",
        "images": [],
        "language": (feed.get("languages") or ["und"])[0],
        "languages": list(feed.get("languages") or ["und"]),
        "originCountry": feed.get("originCountry", ""),
        "originCountryCode": feed.get("originCountryCode", ""),
        "originRegion": feed.get("originRegion", ""),
        "sourceHomepage": feed.get("homepage", ""),
        "importMode": "metadata-only",
        "rightsReview": feed.get("rightsReview", "unknown"),
    }


def restrict_existing_article(article, source_policies):
    """Apply a newly reviewed restricted source policy to old archive rows too."""
    name = str(article.get("quelleName") or article.get("source") or article.get("sourceName") or "").strip().casefold()
    feeds = [feed for feed in source_policies or []
             if str(feed.get("name") or "").strip().casefold() == name
             and feed.get("status") == "approved" and feed.get("importMode") == "metadata-only"
             and not feed.get("metadataNewItemsOnly")]
    if not feeds:
        return article
    entry = {"title": article.get("title"), "link": article.get("link"),
             "published": article.get("pubDate"), "author": article.get("author")}
    for feed in feeds:
        admitted = metadata_article(feed, entry, article.get("kontinent") or (feed.get("categories") or ["Global"])[0])
        if admitted is not None:
            if article.get("id"):
                admitted["id"] = article["id"]
            return admitted
    # An old external/non-HTTPS link cannot bypass a restricted publisher's host guard.
    return None
