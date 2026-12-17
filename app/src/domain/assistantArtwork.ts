/** Artwork selection uses only the serving box's public display identity. */
export function assistantArtwork(assistantName:string,executiveName:string){
 const pepper=assistantName.trim().toLowerCase()==='pepper'&&executiveName.trim().toLowerCase()==='austin';
 return {
  variant:pepper?'pepper-austin':'default',
  portraitClass:pepper?' assistant-artwork-pepper':'',
  sidebarFigure:pepper?'/pepper-strawberry-blonde-superhero.png':'/ally-superhero.png',
  staffProfiles:pepper?['plato','content','new-bot-4']:[],
 };
}
