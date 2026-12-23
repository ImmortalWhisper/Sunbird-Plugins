/// The button can remain visible for a frame after changing conversations.
pub fn draft(
   author: Option<u64>,
   source: Option<u64>,
   open: Option<u64>,
) -> Result<String, &'static str> {
   let Some(id) = author.filter(|id| *id != 0) else {
      return Err("Author unavailable");
   };
   if source.is_none_or(|id| id == 0) || source != open {
      return Err("Open the original channel to mention this author");
   }
   Ok(format!("<@{id}> "))
}

#[cfg(test)]
mod tests {
   use super::draft;

   #[test]
   fn preserves_the_full_author_id_and_trailing_space() {
      assert_eq!(
         draft(Some(1234567890123456789), Some(7), Some(7)).unwrap(),
         "<@1234567890123456789> "
      );
   }

   #[test]
   fn rejects_stale_or_incomplete_rows() {
      for invalid in [None, Some(0)] {
         assert!(draft(invalid, Some(7), Some(7)).is_err());
         assert!(draft(Some(1), invalid, invalid).is_err());
      }
      assert!(draft(Some(1), Some(7), Some(8)).is_err());
      assert!(draft(Some(1), Some(7), None).is_err());
   }
}
