---
title: 'Welcome to Galena'
subtitle: 'Your basecamp for the grand tour. Find your hotel, check in, and settle into the Driftless.'
totalDistance: '6 locations'
estimatedTime: 'Explore at your pace'
kmlFile: '/routes/galena-basecamp.kml'
kind: basecamp
printLayout: letter-landscape
referenceImages:
  - src: /images/galena-downtown-annotated.png
    alt: 'Annotated satellite map identifying DeSoto House Hotel, registration at East Galena Town Hall, and trailer storage at Galena Municipal Swimming Pool, with parking and shuttle notes.'
    caption: 'Downtown arrival · Host hotel, registration & trailer storage'
    width: 1164
    height: 734
  - src: /images/galena-lodging-annotated.png
    alt: 'Annotated satellite map identifying Wyndham Garden, Country Inn & Suites by Radisson, and Palace Campground & RV Resort northwest of downtown Galena.'
    caption: 'Lodging & camping · Hotels and Palace Campground'
    width: 952
    height: 642
printInsets:
  - id: lodging
    title: 'Detail A · Lodging & Camping'
    position: top-right
    categories: [hotel, campground]
    labelLocations: true
  - id: downtown
    title: 'Detail B · Downtown & Pool Parking'
    position: bottom-left
    categories: [host-hotel, registration, trailer-parking]
printCallouts:
  - category: host-hotel
    number: 1
    label: Host Hotel
    detail: DeSoto House Hotel
    overviewPosition: [0.56, 0.47]
    detailPosition: [0.02, 0.04]
  - category: registration
    number: 2
    label: Registration
    detail: East Galena Town Hall
    overviewPosition: [0.72, 0.83]
    detailPosition: [0.50, 0.66]
  - category: trailer-parking
    number: 3
    label: Trailer Parking
    detail: Galena Municipal Swimming Pool
    overviewPosition: [0.78, 0.54]
    detailPosition: [0.52, 0.26]
order: 1
notice: 'Event locations for your arrival in Galena. This map contains places, not a driving route. Confirm event access, registration times, and trailer-parking availability with the organizer.'
printNote: 'Callouts 1–3 identify the Host Hotel, Registration, and swimming-pool Trailer Parking. Insets A/B enlarge the boxed areas. Leader lines identify places, not driving routes.'
navigation:
  label: 'Hotel → registration'
  origin: [42.41466, -90.4296417]
  destination: [42.4123805, -90.4281869]
legendItems:
  - id: host-hotel
    label: Host Hotel
    iconType: star
    color: '#a61c24'
    kmlStyles: [style-host-hotel]
  - id: registration
    label: Registration
    iconType: flag
    color: '#28633d'
    kmlStyles: [style-townhall]
  - id: trailer-parking
    label: Trailer Parking
    iconType: parking
    color: '#006978'
    kmlStyles: [style-parking]
  - id: campground
    label: Campground
    iconType: camp
    color: '#48702f'
    kmlStyles: [style-camping]
  - id: hotel
    label: Other Hotels
    iconType: bed
    color: '#245c9a'
    kmlStyles: [style-hotel]
---

## Your Galena field guide

A good tour starts with an easy arrival. Select a place below to find it on the map. These are independent destinations, **not ordered driving instructions**.

<ol class="turn-list">
<li><button data-turn data-lat="42.41466" data-lng="-90.4296417"><span class="step-distance">HOST HOTEL · START HERE</span><strong>DeSoto House Hotel</strong><span>230 S Main St, Galena, IL 61036. Your host hotel in the heart of downtown.</span></button></li>
<li><button data-turn data-lat="42.4123805" data-lng="-90.4281869"><span class="step-distance">REGISTRATION</span><strong>East Galena Town Hall</strong><span>725 Park Ave, Galena, IL 61036. Registration and limited trailer parking; confirm availability before arrival.</span></button></li>
<li><button data-turn data-lat="42.4169951" data-lng="-90.414229"><span class="step-distance">TRAILER PARKING</span><strong>Galena Municipal Swimming Pool</strong><span>1811 Field St, Galena, IL 61036. Trailer-parking location listed in the supplied KML; check event arrangements.</span></button></li>
<li><button data-turn data-lat="42.4349538" data-lng="-90.4494661"><span class="step-distance">CAMPING &amp; RV</span><strong>Palace Campground &amp; RV Resort</strong><span>11357 US Hwy 20 W, Galena, IL 61036. Confirm reservations and vehicle access directly.</span></button></li>
<li><button data-turn data-lat="42.4374125" data-lng="-90.4495203"><span class="step-distance">OTHER HOTEL</span><strong>Country Inn &amp; Suites</strong><span>11334 Oldenburg Ln, Galena, IL 61036.</span></button></li>
<li><button data-turn data-lat="42.4385037" data-lng="-90.4516035"><span class="step-distance">OTHER HOTEL</span><strong>Wyndham Garden Galena</strong><span>11383 US Hwy 20 W, Galena, IL 61036.</span></button></li>
</ol>

## Before you set out

Keep a printed copy of this guide in the car. Download your preferred offline map in advance, obey local signs, and let a passenger handle the map while you drive.

The navigation buttons open **host hotel → registration only**. They do not visit all six locations. External map services calculate their own routes.
