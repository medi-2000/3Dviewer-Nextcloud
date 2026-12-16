# Print thumbnails – experimental branch

Windows Preview3D projects Z-up meshes onto an orthographic plane, fits the projected extent to 90% of the square and uses direct lighting, depth relief and supersampling. Nextcloud's STL and 3MF loaders rotate their models into Y-up. This branch uses a top Y-up orthographic camera with matching orientation and 5% padding, antialiasing and adjustable depth-based surface shading. The fixed print material is used only for the thumbnail, not the live model; mapped and vertex-colored models retain their materials. Other formats retain their previous rendering and materials.

Admin settings: view, model color, transparent or solid background, light, relief and padding. Settings apply to newly created STL/3MF thumbnails. The existing persistent ETag-keyed cache remains intact; old images are not automatically regenerated. Nextcloud's own preview cache is separate. This is intentionally a non-destructive first iteration. Existing 512 px output, worker time and download limits remain in place. The object-URL eviction fix prevents a broken thumbnail from hiding the Files app's native preview.

The Windows software renderer's depth-neighbour contact shadows and multipass supersampling are not yet ported. Visual comparison on real cutters/stamps and a test Nextcloud instance is required before deployment. Illustrator/EPS support is out of scope.
