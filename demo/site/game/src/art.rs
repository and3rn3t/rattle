//! The picture beside each round's title. A round names its picture in rounds.json; the
//! drawings are the files in `art/`, and the only markup the game ever sets as markup.

/// The names of the pictures.
pub const PICTURES: [&str; 10] = ["arrow-up", "boss", "chest", "dial", "heart", "potion", "star", "tag", "trade", "trophy"];

/// A picture's SVG, or `None` for a name that is not a picture.
pub fn picture(name: &str) -> Option<&'static str> {
    Some(match name {
        "arrow-up" => include_str!("../art/arrow-up.svg"),
        "boss" => include_str!("../art/boss.svg"),
        "chest" => include_str!("../art/chest.svg"),
        "dial" => include_str!("../art/dial.svg"),
        "heart" => include_str!("../art/heart.svg"),
        "potion" => include_str!("../art/potion.svg"),
        "star" => include_str!("../art/star.svg"),
        "tag" => include_str!("../art/tag.svg"),
        "trade" => include_str!("../art/trade.svg"),
        "trophy" => include_str!("../art/trophy.svg"),
        _ => return None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_file_in_art_is_a_picture() {
        let dir = concat!(env!("CARGO_MANIFEST_DIR"), "/art");
        let mut files: Vec<String> = std::fs::read_dir(dir)
            .unwrap()
            .map(|f| f.unwrap().file_name().into_string().unwrap())
            .filter_map(|f| f.strip_suffix(".svg").map(str::to_owned))
            .collect();
        files.sort();
        let mut named = PICTURES.map(str::to_owned);
        named.sort();
        assert_eq!(files, named);
        for name in PICTURES {
            assert!(picture(name).is_some_and(|svg| svg.contains("<svg")), "{name}");
        }
        assert!(picture("dragon").is_none());
    }
}
