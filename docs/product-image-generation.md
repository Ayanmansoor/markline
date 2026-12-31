# Product image guide (Google Gemini)

Use this guide to turn real product photos into a fixed set of 6 images for every Markline product: 4 studio angles and 2 lifestyle images, all in 4K.

For each product, only the photos and the parts in `[brackets]` change. Everything else stays the same.

## 1. The 6 images

| No. | Image | Background | File name |
|---|---|---|---|
| 1 | Side view (main image) | `#f1f1f1` | `[product]-01-side` |
| 2 | Front angle | `#f1f1f1` | `[product]-02-front-angle` |
| 3 | Back view | `#f1f1f1` | `[product]-03-back` |
| 4 | Top view | `#f1f1f1` | `[product]-04-top` |
| 5 | Lifestyle: close-up, worn | Real location | `[product]-05-lifestyle-close` |
| 6 | Lifestyle: full look, worn | Real location | `[product]-06-lifestyle-look` |

Upload them in this order. The shop card shows image 1 first and image 2 when a customer hovers over it on a computer.

## 2. 4K settings

Writing "4K" in the prompt does not make a 4K file. The size must be chosen in the tool.

| Where you generate | Largest size |
|---|---|
| Gemini app | 2K with a paid plan, 1K without one |
| Gemini API | 4K, with a model that supports it |

*Checked on 1 January 2027 in Google's [Gemini app help](https://support.google.com/gemini/answer/14286560) and [image generation docs](https://aistudio.google.com/docs/image-generation).*

Use these API settings:

- Model: `gemini-3.1-flash-image`, or a newer image model that lists 4K
- Aspect ratio: `4:5`
- Image size: `4K`

Google AI Studio may also show a 4K option for the model you choose. If you only have the Gemini app, generate at 2K and use an upscaler. Check the beads, stitching and logo afterwards, because upscaling can change small details.

**Save two files for each image:**

| File | Size | Use |
|---|---|---|
| Master | 3200 × 4000 px, PNG | Keep for ads, print and future edits |
| Website | 1600 × 2000 px, WebP | Upload to the shop, so pages load quickly |

## 3. Photos you need

Gemini can only copy what it can see. If you give it only a side photo, it will invent the back and the top.

Take these photos of the real product:

- [ ] Side, toe pointing right
- [ ] Front angle, toe pointing to the lower right
- [ ] Back
- [ ] Top
- [ ] Close-up of the decoration, buckle or logo

Photos should be sharp, evenly lit, true in colour, at least 1000 px wide, and show the full product.

**For every image, attach the photo of that angle first**, then the close-up. For lifestyle images, attach the side, front-angle and close-up photos.

## 4. Studio images (1 to 4)

### Layout

| Setting | Value |
|---|---|
| Shape | 4:5 portrait |
| Background | `#f1f1f1` (RGB 241, 241, 241), flat |
| Product centre | 50% across, 54% down from the top |
| Shadow | Very light, only where the product touches the ground |

| Image | Product size | On the 3200 × 4000 master |
|---|---|---|
| 1. Side | 60% of image width | 1920 px wide |
| 2. Front angle | 55% of image width | 1760 px wide |
| 3. Back | 45% of image height | 1800 px high |
| 4. Top | 55% of image height | 2200 px high |

In images 1 and 2, the product must not be taller than 55% of the image. Make tall products, such as boots, smaller until they fit.

```text
Image 1 (side view)
+--------------------------------+
|                                |
|          empty space           |
|                                |
|                                |
|<-20%->+----------------+<-20%->|
|       |  PRODUCT  60%  |       |  <- centre at 54% from top
|       +----------------+       |
|                                |
|          empty space           |
|                                |
+--------------------------------+
        4:5 portrait, #f1f1f1
```

### Studio prompt

Paste this prompt, then replace `[VIEW BLOCK]` with one of the four blocks below it. Generate one image at a time.

```text
Edit the attached product photos into one clean e-commerce catalogue image.
The first photo shows the angle to use. The other photos show details.

PRODUCT
- Item: [e.g. women's ethnic slip-on sandal with block heel and platform]
- Colour: [e.g. antique gold]
- Material and details: [e.g. beaded and sequinned open-toe upper, metallic
  gold insole, decorated heel and platform]
- Show exactly one single shoe.

KEEP THE PRODUCT EXACTLY THE SAME
Use the attached photos as the only source for the product. Keep its shape,
proportions, heel height, sole thickness, colour, material, texture, pattern,
stitching, decoration and logo. Do not redesign, simplify, add or remove
anything.

[VIEW BLOCK]

FRAMING
Portrait image, 4:5 aspect ratio. The product is centred left to right. Its
centre is slightly below the middle, about 54% down from the top. The full
product is visible, with clear empty space on every side.

BACKGROUND
One flat, solid colour from edge to edge: #f1f1f1 (RGB 241, 241, 241). No
gradient, vignette, texture, floor line, wall, props or spots.

LIGHT AND SHADOW
Soft, even, neutral white studio light with true colours. Add only a very
faint, soft shadow where the product touches the ground. No reflection.

DETAIL
Real product photography. The whole product is in sharp focus. Material
grain, stitching and each bead or stone are clear and natural.

DO NOT ADD
Text, watermark, new logo, border, person, foot, hand, box or second product.
```

**Block 1: side**

```text
VIEW
Straight side view at product level, toe pointing right, heel on the left,
sole level. The product fills 60% of the image width, with 20% empty space on
the left and right. Its height is never more than 55% of the image height.
```

**Block 2: front angle**

```text
VIEW
Three-quarter front view, toe pointing towards the lower right, camera
slightly above the product. The front, the upper and the outer side are all
visible. The product fills 55% of the image width. Its height is never more
than 55% of the image height.
```

**Block 3: back**

```text
VIEW
Straight back view at product level. The heel faces the camera and is
vertical and centred. The product fills 45% of the image height.
```

**Block 4: top**

```text
VIEW
Top-down view from directly above, toe pointing up, product straight and not
rotated. The insole and the full upper are visible. The product fills 55% of
the image height.
```

## 5. Lifestyle images (5 and 6)

These show the product worn in a real place. They do not use the `#f1f1f1` background.

Both images are framed without a face. This keeps attention on the product and avoids creating a person who looks like someone real.

### Choose a scene

Use the same scene for images 5 and 6 of a product.

| Product type | Location | Clothing |
|---|---|---|
| Ethnic or festive | Bright haveli courtyard, stone floor, a few marigolds | Saree, lehenga or kurta set |
| Party heels | Elegant hotel lobby, marble floor, warm lights | Long evening dress |
| Casual sandals or flats | Sunny cafe terrace, tiled floor | Cropped jeans or cotton trousers |
| Office or formal | Modern office entrance, clean stone floor | Tailored trousers |
| Sneakers or sports | City street or park path in the morning | Joggers or jeans |

### Lifestyle prompt

Paste this prompt, then replace `[SHOT BLOCK]` with one of the two blocks below it.

```text
Create one realistic lifestyle photograph of an adult wearing the exact
product in the attached photos.

PRODUCT
- Item: [e.g. women's ethnic slip-on sandal with block heel and platform]
- Colour: [e.g. antique gold]
- Material and details: [e.g. beaded and sequinned open-toe upper, metallic
  gold insole, decorated heel and platform]
- The person wears one matching pair, left and right.

KEEP THE PRODUCT EXACTLY THE SAME
Use the attached photos as the only source for the product. Keep its shape,
heel height, sole thickness, colour, material, pattern, decoration and logo.
Do not redesign, simplify, add or remove anything.

SCENE
- Person: adult Indian [woman / man]
- Location: [from the scene table]
- Clothing: [from the scene table], in a plain, soft colour that contrasts
  with the product. The clothing does not cover the product.

[SHOT BLOCK]

REALISM
Looks like a photo from a professional camera, not an illustration or a 3D
render. Natural skin texture, correct feet and toes, natural fabric folds.
The product fits the feet correctly, carries the body's weight and casts a
real shadow on the ground. No plastic skin and no heavy retouching.

LIGHT AND COLOUR
Soft natural daylight or the real light of the location. The product colour
matches the attached photos, with no strong colour filter.

FRAMING
Portrait image, 4:5 aspect ratio. Both shoes are fully visible, in sharp
focus, and away from the edges of the image.

DO NOT ADD
Face, text, watermark, other brand logos, other people or other footwear.
```

**Block 5: close-up**

```text
SHOT
Close-up from just below the knee down to the ground. Low camera near shoe
height, 85 mm lens look. The person stands naturally with one foot slightly in
front, showing the side and the front of the shoes. The shoes together fill
about 60% of the image width. The background is softly blurred.
```

**Block 6: full look**

```text
SHOT
Wider shot from the waist down to the ground, 50 mm lens look. The person is
taking a relaxed step, with the clothing moving naturally. The shoes are the
clear focus in the lower half of the image, with ground visible below them.
The location is recognisable but slightly soft.
```

## 6. Fix a bad result

Reply in the same chat with one fix at a time. If the product itself has changed, start a new chat with the original photos.

| Problem | Send this |
|---|---|
| Background is not flat | `Keep the product unchanged. Make the entire background one flat colour, #f1f1f1, with no gradient or spots.` |
| Wrong product size | `Keep everything the same, but resize the product so it fills [60% of the image width].` |
| Wrong position | `Keep the size the same. Centre the product left to right, with its centre 54% down from the top.` |
| Shadow too dark | `Keep the product unchanged. Leave only a very faint, soft shadow where it touches the ground.` |
| Lifestyle looks artificial | `Keep the product and pose. Make it look like an unedited camera photo, with natural skin texture and natural light.` |
| Feet or toes look wrong | `Keep the product and scene. Correct the feet so they have natural anatomy and fit the shoes properly.` |
| Left and right shoes differ | `Make both shoes a matching pair, identical in design to the attached product photos.` |

## 7. Final correction

Gemini follows colours and percentages approximately. Correct the studio images in Photoshop, Photopea or Canva:

1. Create a 3200 × 4000 px canvas filled with `#f1f1f1`.
2. Remove the background from the Gemini image and place the product on the canvas.
3. Resize the product using the size table in section 4.
4. Set its centre at X 1600, Y 2160.
5. Add a faint shadow if it was lost.
6. Save the master as PNG, then export the 1600 × 2000 px WebP.

Save the canvas as a template and reuse it. For lifestyle images, only crop to 4:5 and export the same two sizes.

## 8. Check before uploading

**All 6 images**

- [ ] Colour, shape, heel height and decoration match the real product
- [ ] Logo and text are correct
- [ ] Number of straps and buckles is correct
- [ ] Details are still clear at 100% zoom
- [ ] The website file is 1600 × 2000 px

**Studio images**

- [ ] Background is `#f1f1f1` in all four corners
- [ ] Size and position match the other products

**Lifestyle images**

- [ ] Feet, toes and legs look natural
- [ ] Left and right shoes match
- [ ] No face or other brand is visible

Do not upload an image that shows the product differently from what the customer will receive. Generate it again instead.

Google adds an invisible SynthID watermark to generated images, which identifies them as made with AI.

## 9. Order of work

1. Test all 6 images on 3 products: one flat, one with a heel and one with heavy decoration.
2. Test at 1K or 2K first, and generate in 4K once the prompt works.
3. Put the results side by side and compare the product, size and position.
4. Adjust the prompts if needed, then keep them fixed.
5. Generate the remaining products, changing only the photos and the parts in `[brackets]`.
