export type NewsletterReferenceKind = 'headshot' | 'example' | 'reference';
export interface NewsletterReference {id:string;name:string;kind:NewsletterReferenceKind;originalBytes:number;}
export interface NewsletterTurn {id:string;prompt:string;reply:string;createdAt:string;baseHash:string;proposal?:{headline:string;article:string};applied?:boolean;}
export interface NewsletterDraft {id:string;revision:number;subject:string;headline:string;article:string;notes:string;bannerDirection:string;bannerId?:string;references?:NewsletterReference[];discussion?:NewsletterTurn[];createdAt:string;updatedAt:string;}
