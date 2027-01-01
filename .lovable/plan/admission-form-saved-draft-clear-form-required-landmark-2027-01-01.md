# Admission Form: saved draft, Clear Form, required Landmark

Goal: nothing typed in the Admission Form is lost before submission, applicants can wipe the form when they want, and Landmark cannot be left empty.

## What applicants will see

1. **Saved draft**
  - Everything typed or selected is saved on the device and comes back after a refresh, a lost connection, a closed tab or the Back button.
  - After a restore, a short line at the top says: "Your saved details were restored. Please add the photo, documents and signature again." Those images are never saved in the draft.
  - The draft is deleted only after a successful submission or Clear Form. A failed submission keeps it.
2. **Clear Form**
  - A button in the "Application progress" card at the top, disabled while submitting.
  - It asks: "Are you sure you want to clear the form? All entered draft details will be reset." Cancel changes nothing. Confirming empties every field, photo and document, then shows a short message.
  - Session and "Form Filled in by" stay, because they are locked values.
3. **Landmark required**
  - Red `*` beside the label. An empty or spaces-only Landmark stops the submission with "Landmark is required".
  - Existing applications with no Landmark are unaffected.

## Corrections to your draft plan


| Your draft                              | Problem                                                                                                   | This plan                                                                                     |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| One storage key, `admission_form_draft` | On a shared phone or computer, the next account would see the previous child's details                    | One draft per account: `admission_form_draft:<user id>`                                       |
| Clear with `formRef.current.reset()`    | Native reset returns fields to their restored values and does not clear the Village box                   | Delete the draft, clear the states and rebuild the fields empty                               |
| Save 400 ms after typing                | Closing the tab within that time loses the last words, and a late save could bring back a submitted draft | Save immediately when the page is hidden or left; cancel any pending save on submit and Clear |
| Save on `input` and `change` only       | Tapping a village button fills the address without either event                                           | Village buttons and auto-fill also trigger a save                                             |
| Read only the fields on screen          | Permanent Address disappears when "same as Present" is ticked, so its text would be lost                  | Keep the last typed values and restore them when it is unticked                               |


## Privacy point to approve

As you asked for all text inputs, the draft includes the student's Aadhar number. It stays unencrypted in that browser until submission or Clear Form. Separate drafts stop other accounts seeing it in the app, but someone with technical access to a shared computer could still read it.

If applicants often use cyber cafés, the safer option is to leave the Aadhar number out of the draft and ask for it again after a restore. Tell me if you prefer that; otherwise it is saved.

## Technical details

- **New `src/lib/admission-draft.ts**`: load, save and clear helpers.
  - Accept only known field names and text values, with a length cap. Ignore damaged data. Restore Class, Sex and Religion only if they are still valid options.
  - Wrap storage access in `try/catch`, so the form still works when storage is full or blocked.
  - Never store files, session, user ID inside the draft body, or "Form Filled in by".
- `**src/pages/NewAdmissionForm.tsx**`
  - Load the draft once the signed-in user is known, before the fields appear. Pass values as `defaultValue`, and as initial state for the Village box, without running address auto-fill, so a corrected Post Office or PIN is not overwritten.
  - Keep the latest values in a ref and delay only the storage write by 400 ms. Typing causes no extra re-render, which protects the phone-keyboard fix.
  - Flush on `pagehide`, `visibilitychange` (hidden) and leaving the page. Save controlled values (date of birth, class, sex, religion, same address) when they change.
  - Clear Form uses the existing `AlertDialog`, releases the photo preview and changes a `key` to rebuild the fields.
  - Delete the draft only after the insert returns an application ID.
- `**src/lib/form-validation.ts**`: in `admissionFormSchema` only, `landmark: z.string().trim().min(1, "Landmark is required").max(200, "Too long")`. The form uses `noValidate`, so this rule does the blocking; the `required` attribute only marks the field.
- **No database change.** Landmark is enforced by the form, like the other required text fields.

## Checks

- Automated tests: restore after reopening, separate drafts per account, damaged data ignored, Clear Form empties everything including Village, draft removed after success but kept after failure, and empty or spaces-only Landmark blocked.
- Phone-size browser test with sample data: type, refresh, restore, toggle Permanent Address, clear, and confirm the cursor stays in the field during a save.
- Run the full existing test suite and check the build result.
- A real Gboard keyboard and a live submission need a final check on your phone after publishing.

## Not changed

Admission Test Form (its Landmark stays optional), session lock, application numbers, Admission Date, uploads, camera, approval, SMS, and EduNest or Fee Portal sync.

## Optional idea

Class, Sex and Religion show `*`, but the form does not currently stop a submission when they are empty. I can add that check if you want it.  - Yes I want not go without these data be filled 